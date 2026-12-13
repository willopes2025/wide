export type Provedor = 'meta' | 'zapi' | 'evolution';

/**
 * Conexões de WhatsApp (Meta oficial, Z-API e Evolution/QR code).
 * Mesmo código das conexões do sistema da Aritana: texto, mídia, citação, reação, apagar para todos,
 * status (entregue/lida) e, no Evolution, o histórico guardado no servidor.
 */

export class ErroCanal extends Error {}

type Cfg = Record<string, string>;

export interface Midia {
  conteudo: Buffer;
  mime: string;
  nome: string;
}

export interface MensagemSaida {
  para: string;
  tipo: 'texto' | 'template' | 'imagem' | 'audio' | 'video' | 'documento';
  texto?: string;
  template?: { nome: string; idioma: string; parametros: string[] };
  midia?: Midia;
  /** Responder citando uma mensagem da conversa. */
  citar?: AlvoMensagem & { texto: string | null };
}

/** Uma mensagem que já está no WhatsApp (para citar, reagir ou apagar). */
export interface AlvoMensagem {
  idExterno: string;
  /** Mandada por este número (e não pelo contato). */
  minha: boolean;
}

export type TipoMensagem = 'texto' | 'imagem' | 'audio' | 'video' | 'documento' | 'localizacao' | 'outro';

export interface MensagemEntrada {
  telefone: string;
  nome: string | null;
  idExterno: string;
  minha: boolean;
  tipo: TipoMensagem;
  texto: string | null;
  /** Como baixar a mídia (id da Meta, link da Z-API ou a mensagem inteira no Evolution). */
  midia?: { ref: string; mime: string | null; nome: string | null };
  quando: Date;
  citaIdExterno?: string;
  /** Id da conversa no WhatsApp (ex.: 5527...@s.whatsapp.net ou 1234@lid). */
  jid?: string;
  grupo?: boolean;
  autorGrupo?: string;
}

export interface ReacaoEntrada {
  idExterno: string;
  emoji: string;
  minha: boolean;
}

export interface StatusEntrada {
  idExterno: string;
  status: 'enviada' | 'entregue' | 'lida' | 'falhou';
  erro?: string;
}

export interface Lido {
  mensagens: MensagemEntrada[];
  status: StatusEntrada[];
  reacoes: ReacaoEntrada[];
  apagadas: string[];
}

export interface Conexao {
  enviar(m: MensagemSaida): Promise<{ idExterno: string }>;
  reagir?(para: string, alvo: AlvoMensagem, emoji: string): Promise<void>;
  /** Grupos: sem argumento só lê; com true/false liga ou desliga (mantém as outras configurações). */
  grupos?(ligar?: boolean): Promise<boolean>;
  apagar?(para: string, alvo: AlvoMensagem): Promise<void>;
  baixarMidia(ref: string): Promise<{ conteudo: Buffer; mime: string }>;
}

/** Interface antiga, usada pela régua, campanhas, agente e templates. */
export interface Canal {
  enviarTexto(para: string, texto: string): Promise<{ idExterno: string | null }>;
  enviarTemplate?(para: string, nome: string, idioma: string, parametros: string[]): Promise<{ idExterno: string | null }>;
}

/** Campos de configuração pedidos na tela para cada tipo de conexão. */
export const CAMPOS_PROVEDOR: Record<Provedor, { chave: string; rotulo: string; segredo?: boolean }[]> = {
  meta: [
    { chave: 'phoneNumberId', rotulo: 'Phone number ID' },
    { chave: 'wabaId', rotulo: 'ID da conta do WhatsApp (WABA), para os templates' },
    { chave: 'token', rotulo: 'Token de acesso', segredo: true },
  ],
  zapi: [
    { chave: 'instancia', rotulo: 'ID da instância' },
    { chave: 'token', rotulo: 'Token da instância', segredo: true },
    { chave: 'clientToken', rotulo: 'Client-Token da conta', segredo: true },
  ],
  evolution: [
    { chave: 'url', rotulo: 'Endereço do servidor (https://...)' },
    { chave: 'instancia', rotulo: 'Nome da instância' },
    { chave: 'chave', rotulo: 'API key', segredo: true },
  ],
};

function exigir(cfg: Cfg, campos: string[]) {
  const falta = campos.filter((c) => !cfg[c]);
  if (falta.length) throw new ErroCanal(`Configuração do número incompleta: falta ${falta.join(', ')}.`);
}

/* eslint-disable @typescript-eslint/no-explicit-any */

// ------------------------------------------------------------------ Meta (API oficial)

const graph = () => (process.env.META_GRAPH_URL || 'https://graph.facebook.com/v21.0').replace(/\/$/, '');

class Meta implements Conexao {
  constructor(private c: Cfg) {
    exigir(c, ['phoneNumberId', 'token']);
  }

  private async chamar<T>(caminho: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetch(/^https?:/.test(caminho) ? caminho : `${graph()}/${caminho}`, {
        ...init,
        headers: { authorization: `Bearer ${this.c.token}`, ...(init.body && !(init.body instanceof FormData) ? { 'content-type': 'application/json' } : {}) },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      throw new ErroCanal(`A Meta não respondeu: ${(e as Error).message}`);
    }
    const j = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
    if (!res.ok) {
      const msg = j.error?.message ?? `a Meta respondeu ${res.status}`;
      if (j.error?.code === 131047 || /24 hours|re-engagement/i.test(msg)) throw new ErroCanal('Fora da janela de 24h: só sai template aprovado.');
      throw new ErroCanal(`WhatsApp oficial: ${msg}`);
    }
    return j;
  }

  private async subirMidia(m: Midia) {
    const fd = new FormData();
    fd.append('messaging_product', 'whatsapp');
    fd.append('type', m.mime);
    fd.append('file', new Blob([new Uint8Array(m.conteudo)], { type: m.mime }), m.nome);
    return (await this.chamar<{ id: string }>(`${this.c.phoneNumberId}/media`, { method: 'POST', body: fd })).id;
  }

  async enviar(m: MensagemSaida) {
    const corpo: Record<string, unknown> = { messaging_product: 'whatsapp', recipient_type: 'individual', to: m.para, ...(m.citar && m.tipo !== 'template' ? { context: { message_id: m.citar.idExterno } } : {}) };
    if (m.tipo === 'texto') Object.assign(corpo, { type: 'text', text: { body: m.texto ?? '', preview_url: true } });
    else if (m.tipo === 'template') {
      const t = m.template!;
      Object.assign(corpo, {
        type: 'template',
        template: { name: t.nome, language: { code: t.idioma }, components: t.parametros.length ? [{ type: 'body', parameters: t.parametros.map((p) => ({ type: 'text', text: p || '-' })) }] : [] },
      });
    } else {
      const id = await this.subirMidia(m.midia!);
      const tipo = { imagem: 'image', audio: 'audio', video: 'video', documento: 'document' }[m.tipo];
      Object.assign(corpo, { type: tipo, [tipo]: { id, ...(m.texto && m.tipo !== 'audio' ? { caption: m.texto } : {}), ...(m.tipo === 'documento' ? { filename: m.midia!.nome } : {}) } });
    }
    const r = await this.chamar<{ messages?: { id: string }[] }>(`${this.c.phoneNumberId}/messages`, { method: 'POST', body: JSON.stringify(corpo) });
    const id = r.messages?.[0]?.id;
    if (!id) throw new ErroCanal('A Meta não devolveu o id da mensagem.');
    return { idExterno: id };
  }

  async reagir(para: string, alvo: AlvoMensagem, emoji: string) {
    await this.chamar(`${this.c.phoneNumberId}/messages`, { method: 'POST', body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: para, type: 'reaction', reaction: { message_id: alvo.idExterno, emoji } }) });
  }

  async baixarMidia(ref: string) {
    const info = await this.chamar<{ url: string; mime_type: string }>(ref);
    const res = await fetch(info.url, { headers: { authorization: `Bearer ${this.c.token}` }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new ErroCanal(`Não foi possível baixar a mídia (${res.status}).`);
    return { conteudo: Buffer.from(await res.arrayBuffer()), mime: info.mime_type };
  }
}

/** Webhook da Meta: vários números no mesmo corpo, agrupados por phone_number_id. */
export function lerMeta(corpo: unknown): { phoneNumberId: string; lido: Lido }[] {
  const grupos = new Map<string, Lido>();
  const g = (pid: string) => {
    if (!grupos.has(pid)) grupos.set(pid, { mensagens: [], status: [], reacoes: [], apagadas: [] });
    return grupos.get(pid)!;
  };
  for (const e of ((corpo as any)?.entry ?? []) as any[]) {
    for (const ch of e?.changes ?? []) {
      const v = ch?.value ?? {};
      const pid = v?.metadata?.phone_number_id;
      if (!pid) continue;
      const out = g(String(pid));
      const nomes = new Map(((v.contacts ?? []) as any[]).map((c) => [String(c.wa_id), c.profile?.name ?? null]));
      for (const m of (v.messages ?? []) as any[]) {
        const tipo = String(m.type);
        if (tipo === 'reaction') {
          if (m.reaction?.message_id) out.reacoes.push({ idExterno: String(m.reaction.message_id), emoji: String(m.reaction.emoji ?? ''), minha: false });
          continue;
        }
        const cartoes = tipo === 'contacts' ? ((m.contacts ?? []) as any[]).map((c) => `👤 ${c.name?.formatted_name ?? 'Contato'}${c.phones?.[0]?.wa_id || c.phones?.[0]?.phone ? ` · +${String(c.phones[0].wa_id ?? c.phones[0].phone).replace(/\D/g, '')}` : ''}`).join('\n') : null;
        const mapa: Record<string, TipoMensagem> = { text: 'texto', image: 'imagem', audio: 'audio', voice: 'audio', video: 'video', document: 'documento', sticker: 'imagem', location: 'localizacao', button: 'texto', interactive: 'texto' };
        const midia = ['image', 'audio', 'voice', 'video', 'document', 'sticker'].includes(tipo) && m[tipo]?.id ? { ref: String(m[tipo].id), mime: m[tipo].mime_type ?? null, nome: m[tipo].filename ?? null } : undefined;
        const texto =
          cartoes ?? m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? m[tipo]?.caption ??
          (tipo === 'location' ? `📍 ${m.location?.latitude},${m.location?.longitude}${m.location?.name ? ` · ${m.location.name}` : ''}` : null);
        out.mensagens.push({
          telefone: String(m.from).replace(/\D/g, ''),
          nome: nomes.get(String(m.from)) ?? null,
          idExterno: String(m.id),
          minha: false,
          tipo: cartoes ? 'texto' : (mapa[tipo] ?? 'outro'),
          citaIdExterno: m.context?.id ? String(m.context.id) : undefined,
          texto: texto ?? (mapa[tipo] ? null : `[mensagem do tipo ${tipo}]`),
          midia,
          quando: new Date(Number(m.timestamp ?? Date.now() / 1000) * 1000),
        });
      }
      for (const s of (v.statuses ?? []) as any[]) {
        const mapa: Record<string, StatusEntrada['status']> = { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'falhou' };
        if (mapa[s.status]) out.status.push({ idExterno: String(s.id), status: mapa[s.status], erro: s.errors?.[0]?.title ?? s.errors?.[0]?.message });
      }
    }
  }
  return [...grupos].map(([phoneNumberId, lido]) => ({ phoneNumberId, lido }));
}

// ------------------------------------------------------------------ Z-API

const zapiBase = () => (process.env.ZAPI_URL || 'https://api.z-api.io').replace(/\/$/, '');

class ZApi implements Conexao {
  constructor(private c: Cfg) {
    exigir(c, ['instancia', 'token']);
  }

  private async chamar<T>(caminho: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${zapiBase()}/instances/${encodeURIComponent(this.c.instancia)}/token/${encodeURIComponent(this.c.token)}/${caminho}`, {
        ...init,
        headers: { 'content-type': 'application/json', ...(this.c.clientToken ? { 'client-token': this.c.clientToken } : {}) },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      throw new ErroCanal(`A Z-API não respondeu: ${(e as Error).message}`);
    }
    const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string } & T;
    if (!res.ok || j.error) throw new ErroCanal(`Z-API: ${j.message ?? j.error ?? `respondeu ${res.status}`}`);
    return j;
  }

  async enviar(m: MensagemSaida) {
    let r: { messageId?: string; id?: string; zaapId?: string };
    const dataUri = m.midia ? `data:${m.midia.mime};base64,${m.midia.conteudo.toString('base64')}` : '';
    const citar = m.citar ? { messageId: m.citar.idExterno } : {};
    if (m.tipo === 'texto' || m.tipo === 'template') r = await this.chamar('send-text', { method: 'POST', body: JSON.stringify({ phone: m.para, message: m.texto ?? '', ...citar }) });
    else if (m.tipo === 'imagem') r = await this.chamar('send-image', { method: 'POST', body: JSON.stringify({ phone: m.para, image: dataUri, caption: m.texto ?? '', ...citar }) });
    else if (m.tipo === 'audio') r = await this.chamar('send-audio', { method: 'POST', body: JSON.stringify({ phone: m.para, audio: dataUri, ...citar }) });
    else if (m.tipo === 'video') r = await this.chamar('send-video', { method: 'POST', body: JSON.stringify({ phone: m.para, video: dataUri, caption: m.texto ?? '', ...citar }) });
    else {
      const ext = (m.midia!.nome.split('.').pop() ?? 'pdf').toLowerCase();
      r = await this.chamar(`send-document/${ext}`, { method: 'POST', body: JSON.stringify({ phone: m.para, document: dataUri, fileName: m.midia!.nome, caption: m.texto ?? '', ...citar }) });
    }
    const id = r.messageId ?? r.id ?? r.zaapId;
    if (!id) throw new ErroCanal('A Z-API não devolveu o id da mensagem.');
    return { idExterno: String(id) };
  }

  async reagir(para: string, alvo: AlvoMensagem, emoji: string) {
    if (emoji) await this.chamar('send-reaction', { method: 'POST', body: JSON.stringify({ phone: para, messageId: alvo.idExterno, reaction: emoji }) });
    else await this.chamar('send-remove-reaction', { method: 'POST', body: JSON.stringify({ phone: para, messageId: alvo.idExterno }) });
  }

  async apagar(para: string, alvo: AlvoMensagem) {
    await this.chamar(`messages?messageId=${encodeURIComponent(alvo.idExterno)}&phone=${encodeURIComponent(para)}&owner=${alvo.minha}`, { method: 'DELETE' });
  }

  async baixarMidia(ref: string) {
    if (!/^https?:\/\//i.test(ref)) throw new ErroCanal('Link da mídia inválido.');
    const res = await fetch(ref, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new ErroCanal(`Não foi possível baixar a mídia (${res.status}).`);
    return { conteudo: Buffer.from(await res.arrayBuffer()), mime: (res.headers.get('content-type') ?? 'application/octet-stream').split(';')[0] };
  }
}

export function lerZApi(corpo: unknown): Lido {
  const out: Lido = { mensagens: [], status: [], reacoes: [], apagadas: [] };
  const b = (corpo ?? {}) as any;
  if (b.type === 'ReceivedCallback' && b.reaction) {
    const alvo = b.reaction.referencedMessage?.messageId;
    if (alvo && !b.isGroup) out.reacoes.push({ idExterno: String(alvo), emoji: String(b.reaction.value ?? ''), minha: !!b.fromMe });
  } else if (b.type === 'ReceivedCallback' && !b.isGroup && !b.isNewsletter && b.phone) {
    const cartoes = b.contact ? [b.contact] : (b.contacts ?? []);
    const textoContato = cartoes.length ? cartoes.map((c: any) => `👤 ${c.displayName ?? c.name ?? 'Contato'}${c.phones?.[0] ? ` · +${String(c.phones[0]).replace(/\D/g, '')}` : ''}`).join('\n') : null;
    const tipo: TipoMensagem = textoContato ? 'texto' : b.image ? 'imagem' : b.audio ? 'audio' : b.video ? 'video' : b.document ? 'documento' : b.location ? 'localizacao' : b.sticker ? 'imagem' : b.text ? 'texto' : 'outro';
    const midia = b.image ? { ref: b.image.imageUrl, mime: b.image.mimeType ?? null, nome: null } : b.audio ? { ref: b.audio.audioUrl, mime: b.audio.mimeType ?? null, nome: null } : b.video ? { ref: b.video.videoUrl, mime: b.video.mimeType ?? null, nome: null } : b.document ? { ref: b.document.documentUrl, mime: b.document.mimeType ?? null, nome: b.document.fileName ?? null } : b.sticker ? { ref: b.sticker.stickerUrl, mime: b.sticker.mimeType ?? 'image/webp', nome: null } : undefined;
    out.mensagens.push({
      telefone: String(b.phone).replace(/\D/g, ''),
      nome: b.senderName ?? b.chatName ?? null,
      idExterno: String(b.messageId),
      minha: !!b.fromMe,
      tipo,
      citaIdExterno: b.referenceMessageId ? String(b.referenceMessageId) : undefined,
      texto: textoContato ?? b.text?.message ?? b.image?.caption ?? b.video?.caption ?? b.document?.caption ?? (b.location ? `📍 ${b.location.latitude},${b.location.longitude}` : null) ?? (tipo === 'outro' ? '[mensagem não suportada]' : null),
      midia: midia?.ref ? midia : undefined,
      quando: new Date(Number(b.momment ?? Date.now())),
    });
  }
  if (b.type === 'MessageStatusCallback') {
    const mapa: Record<string, StatusEntrada['status']> = { SENT: 'enviada', RECEIVED: 'entregue', READ: 'lida', PLAYED: 'lida', FAILED: 'falhou' };
    for (const id of (b.ids ?? []) as string[]) if (mapa[b.status]) out.status.push({ idExterno: String(id), status: mapa[b.status] });
    if (b.status === 'DELETED') for (const id of (b.ids ?? []) as string[]) out.apagadas.push(String(id));
  }
  return out;
}

// ------------------------------------------------------------------ Evolution (QR code)

const numeroDoJid = (jid?: string | null) => (jid && /@s\.whatsapp\.net$/.test(jid) ? jid.split('@')[0].split(':')[0].replace(/\D/g, '') : '');

class Evolution implements Conexao {
  constructor(private c: Cfg) {
    exigir(c, ['url', 'instancia', 'chave']);
    // O Evolution embutido fala por dentro do servidor (http); um externo precisa ser https.
    const interno = !!process.env.EVOLUTION_URL && c.url.replace(/\/$/, '') === process.env.EVOLUTION_URL.replace(/\/$/, '');
    if (!interno && !/^https:\/\//.test(c.url)) throw new ErroCanal('O endereço do Evolution precisa começar com https://');
  }

  private get i() {
    return encodeURIComponent(this.c.instancia);
  }

  private async chamar<T>(caminho: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.c.url.replace(/\/$/, '')}/${caminho}`, { ...init, headers: { 'content-type': 'application/json', apikey: this.c.chave }, signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      throw new ErroCanal(`O servidor de WhatsApp não respondeu (${(e as Error).message}).`);
    }
    const j = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (!res.ok) {
      const r = j.response?.message ?? j.message ?? j.error;
      const msg = Array.isArray(r) ? r.map((x) => (typeof x === 'string' ? x : x?.exists === false ? `o número ${x.number ?? ''} não tem WhatsApp` : JSON.stringify(x))).join('; ') : r;
      throw new ErroCanal(`WhatsApp: ${msg ?? `respondeu ${res.status}`}`);
    }
    return j as T;
  }

  async enviar(m: MensagemSaida) {
    const numero = m.para.includes('@g.us') ? m.para : m.para.replace(/\D/g, '');
    const citar = m.citar ? { quoted: { key: { id: m.citar.idExterno, fromMe: m.citar.minha, remoteJid: `${numero}@s.whatsapp.net` }, message: { conversation: m.citar.texto ?? '' } } } : {};
    let r: { key?: { id?: string } };
    if (m.tipo === 'texto' || m.tipo === 'template') {
      r = await this.chamar(`message/sendText/${this.i}`, { method: 'POST', body: JSON.stringify({ number: numero, text: m.texto ?? '', ...citar }) });
    } else if (m.tipo === 'audio') {
      // "encoding": o servidor converte para áudio de voz do WhatsApp (o navegador grava em outro formato).
      r = await this.chamar(`message/sendWhatsAppAudio/${this.i}`, { method: 'POST', body: JSON.stringify({ number: numero, audio: m.midia!.conteudo.toString('base64'), encoding: true, ...citar }) });
    } else {
      const mediatype = m.tipo === 'imagem' ? 'image' : m.tipo === 'video' ? 'video' : 'document';
      r = await this.chamar(`message/sendMedia/${this.i}`, {
        method: 'POST',
        body: JSON.stringify({ number: numero, mediatype, mimetype: m.midia!.mime, caption: m.texto ?? '', media: m.midia!.conteudo.toString('base64'), fileName: m.midia!.nome, ...citar }),
      });
    }
    const id = r.key?.id;
    if (!id) throw new ErroCanal('O servidor de WhatsApp não devolveu o id da mensagem.');
    return { idExterno: String(id) };
  }

  async reagir(para: string, alvo: AlvoMensagem, emoji: string) {
    await this.chamar(`message/sendReaction/${this.i}`, { method: 'POST', body: JSON.stringify({ key: { remoteJid: para.includes('@') ? para : `${para.replace(/\D/g, '')}@s.whatsapp.net`, fromMe: alvo.minha, id: alvo.idExterno }, reaction: emoji }) });
  }

  async apagar(para: string, alvo: AlvoMensagem) {
    await this.chamar(`chat/deleteMessageForEveryone/${this.i}`, { method: 'DELETE', body: JSON.stringify({ id: alvo.idExterno, remoteJid: para.includes('@') ? para : `${para.replace(/\D/g, '')}@s.whatsapp.net`, fromMe: alvo.minha }) });
  }

  async baixarMidia(ref: string) {
    let mensagem: unknown;
    try {
      mensagem = JSON.parse(ref);
    } catch {
      mensagem = { key: { id: ref } };
    }
    const r = await this.chamar<{ base64?: string; mimetype?: string }>(`chat/getBase64FromMediaMessage/${this.i}`, { method: 'POST', body: JSON.stringify({ message: mensagem, convertToMp4: false }) });
    if (!r.base64) throw new ErroCanal('A mídia não está mais disponível no WhatsApp.');
    return { conteudo: Buffer.from(r.base64.replace(/^data:[^;]+;base64,/, ''), 'base64'), mime: (r.mimetype ?? 'application/octet-stream').split(';')[0] };
  }

  /** Mensagens guardadas no servidor entre duas datas, por página (importação do histórico). */
  async *mensagensGuardadas(de: Date, ate: Date) {
    const porPagina = 250;
    for (let pagina = 1; pagina <= 400; pagina++) {
      const r = await this.chamar<Record<string, any>>(`chat/findMessages/${this.i}`, {
        method: 'POST',
        body: JSON.stringify({ where: { messageTimestamp: { gte: de.toISOString(), lte: ate.toISOString() } }, page: pagina, offset: porPagina }),
      });
      const bloco = r.messages ?? r;
      const registros: Record<string, any>[] = Array.isArray(bloco?.records) ? bloco.records : Array.isArray(bloco) ? bloco : [];
      if (!registros.length) return;
      const dentro = registros.filter((d) => {
        const t = Number(d.messageTimestamp ?? 0) * 1000;
        return t >= de.getTime() && t <= ate.getTime();
      });
      yield lerEvolution({ event: 'messages.upsert', data: dentro }).mensagens;
      const total = Number(bloco?.pages ?? 0);
      if ((total && pagina >= total) || registros.length < porPagina) return;
    }
  }

  async grupos(ligar?: boolean) {
    const atual = await this.chamar<Record<string, unknown>>(`settings/find/${this.i}`).catch(() => ({}) as Record<string, unknown>);
    if (ligar === undefined) return !atual.groupsIgnore;
    const manter = ['rejectCall', 'msgCall', 'alwaysOnline', 'readMessages', 'readStatus', 'syncFullHistory'];
    const corpo: Record<string, unknown> = { rejectCall: false, msgCall: '', alwaysOnline: false, readMessages: false, readStatus: false, syncFullHistory: true };
    for (const k of manter) if (atual[k] !== undefined && atual[k] !== null) corpo[k] = atual[k];
    corpo.groupsIgnore = !ligar;
    await this.chamar(`settings/set/${this.i}`, { method: 'POST', body: JSON.stringify(corpo) });
    return ligar;
  }

  /** Pede ao WhatsApp o histórico na próxima vez que o celular conectar. */
  async pedirHistoricoAoConectar() {
    await this.chamar(`settings/set/${this.i}`, {
      method: 'POST',
      body: JSON.stringify({ rejectCall: false, msgCall: '', groupsIgnore: !(await this.grupos()), alwaysOnline: false, readMessages: false, readStatus: false, syncFullHistory: true }),
    });
  }
}

export function lerEvolution(corpo: unknown): Lido {
  const out: Lido = { mensagens: [], status: [], reacoes: [], apagadas: [] };
  const b = (corpo ?? {}) as any;
  const evento = String(b.event ?? '').toLowerCase().replace(/_/g, '.');
  const lista: any[] = Array.isArray(b.data) ? b.data : b.data ? [b.data] : [];
  if (evento === 'messages.upsert') {
    for (const d of lista) {
      const k = d.key ?? {};
      const jid: string = k.remoteJid ?? '';
      if (/@broadcast$|@newsletter$/.test(jid) || jid.includes('broadcast')) continue;
      const grupo = jid.endsWith('@g.us');
      // Contas novas chegam com "@lid"; o número de verdade vem no campo alternativo. Grupo: o "telefone" é o id do grupo.
      const telefone = grupo ? jid.split('@')[0] : numeroDoJid(jid) || numeroDoJid(k.remoteJidAlt) || numeroDoJid(k.senderPn) || numeroDoJid(d.senderPn);
      if (!telefone || !k.id) continue;
      const msg = d.message ?? {};
      if (msg.reactionMessage) {
        if (msg.reactionMessage.key?.id) out.reacoes.push({ idExterno: String(msg.reactionMessage.key.id), emoji: String(msg.reactionMessage.text ?? ''), minha: !!k.fromMe });
        continue;
      }
      if (msg.protocolMessage) {
        const p = msg.protocolMessage;
        if ((p.type === 'REVOKE' || p.type === 0) && p.key?.id) out.apagadas.push(String(p.key.id));
        continue;
      }
      const cartoes = msg.contactMessage ? [msg.contactMessage] : (msg.contactsArrayMessage?.contacts ?? []);
      const textoContato = cartoes.length ? cartoes.map((c: any) => `👤 ${c.displayName ?? 'Contato'}${/waid=(\d+)/.exec(c.vcard ?? '')?.[1] ? ` · +${/waid=(\d+)/.exec(c.vcard)![1]}` : ''}`).join('\n') : null;
      const ctx = msg.extendedTextMessage?.contextInfo ?? msg.imageMessage?.contextInfo ?? msg.videoMessage?.contextInfo ?? msg.audioMessage?.contextInfo ?? msg.documentMessage?.contextInfo ?? msg.stickerMessage?.contextInfo ?? d.contextInfo;
      const doc = msg.documentMessage ?? msg.documentWithCaptionMessage?.message?.documentMessage;
      const tipo: TipoMensagem = textoContato ? 'texto' : msg.imageMessage || msg.stickerMessage ? 'imagem' : msg.audioMessage ? 'audio' : msg.videoMessage ? 'video' : doc ? 'documento' : msg.locationMessage ? 'localizacao' : msg.conversation != null || msg.extendedTextMessage ? 'texto' : 'outro';
      const info = msg.imageMessage ?? msg.stickerMessage ?? msg.audioMessage ?? msg.videoMessage ?? doc;
      out.mensagens.push({
        telefone,
        jid,
        grupo,
        // No grupo, quem escreveu (o nome do grupo vem da instância).
        autorGrupo: grupo && !k.fromMe ? (d.pushName || numeroDoJid(k.participantAlt) || numeroDoJid(k.participant) || 'Participante') : undefined,
        nome: grupo ? null : d.pushName ?? null,
        idExterno: String(k.id),
        minha: !!k.fromMe,
        tipo,
        citaIdExterno: ctx?.stanzaId ? String(ctx.stanzaId) : undefined,
        texto:
          textoContato ?? msg.conversation ?? msg.extendedTextMessage?.text ?? msg.imageMessage?.caption ?? msg.videoMessage?.caption ?? doc?.caption ??
          (msg.locationMessage ? `📍 ${msg.locationMessage.degreesLatitude},${msg.locationMessage.degreesLongitude}` : null) ?? (tipo === 'outro' ? '[mensagem não suportada]' : null),
        // A mídia é baixada mandando a mensagem inteira de volta ao servidor.
        midia: info ? { ref: JSON.stringify({ key: k, message: msg }), mime: info.mimetype ?? (msg.stickerMessage ? 'image/webp' : null), nome: doc?.fileName ?? null } : undefined,
        quando: new Date(Number(d.messageTimestamp ?? 0) * 1000 || Date.now()),
      });
    }
  }
  if (evento === 'messages.update') {
    const mapa: Record<string, StatusEntrada['status']> = { SERVER_ACK: 'enviada', DELIVERY_ACK: 'entregue', READ: 'lida', PLAYED: 'lida', ERROR: 'falhou' };
    for (const d of lista) {
      const id = d.keyId ?? d.key?.id ?? d.messageId;
      const s = mapa[String(d.status ?? d.update?.status ?? '')];
      if (id && s && d.fromMe !== false) out.status.push({ idExterno: String(id), status: s });
      if (id && String(d.status ?? '') === 'DELETED') out.apagadas.push(String(id));
    }
  }
  if (evento === 'messages.delete') {
    for (const d of lista) {
      const id = d.id ?? d.keyId ?? d.key?.id;
      if (id) out.apagadas.push(String(id));
    }
  }
  return out;
}

// ------------------------------------------------------------------ fábrica

export function abrirConexao(provedor: Provedor, cfg: Cfg): Conexao {
  if (provedor === 'meta') return new Meta(cfg);
  if (provedor === 'zapi') return new ZApi(cfg);
  return new Evolution(cfg);
}

export function conexaoEvolution(cfg: Cfg) {
  return new Evolution(cfg);
}

/** Compatibilidade: texto e template pela mesma conexão. */
export function abrirCanal(provedor: Provedor, cfg: Cfg): Canal {
  const c = abrirConexao(provedor, cfg);
  return {
    enviarTexto: (para, texto) => c.enviar({ para, tipo: 'texto', texto }),
    enviarTemplate: provedor === 'meta' ? (para, nome, idioma, parametros) => c.enviar({ para, tipo: 'template', template: { nome, idioma, parametros } }) : undefined,
  };
}

/** Janela de 24h da Meta: texto livre só até 24h depois da última mensagem do contato. */
export function dentroDaJanela(ultimaEntrada: Date | null, agora = new Date()): boolean {
  return !!ultimaEntrada && agora.getTime() - ultimaEntrada.getTime() < 24 * 3_600_000;
}
