import { q, q1, registrar } from '../../db/conexao';
import { agendarTriagem } from '../triagem';
import { urlPublica } from '../config';
import { avisarWide } from '../notificar';
import { abrirConexao, conexaoEvolution, ErroCanal, Lido, lerEvolution, lerZApi, MensagemSaida } from './canais';
import { ConfigWhatsapp, lerConfig } from '../config';
import { configInterna, criarInstancia, estado as estadoEvo, evolutionDisponivel, atualizarInstancia } from './evolution';
import { salvarMidia, tipoPorMime } from './midia';

/**
 * WhatsApp da Wide dentro do Hub (um número, por QR code no Evolution embutido).
 * Cada conversa é ligada a um contato/cliente ou a um lead; telefone novo vira lead "novo" no funil.
 */
export const so = (v?: string | null) => (v ?? '').replace(/\D/g, '');
const fim8 = (t: string) => so(t).slice(-8);

export async function numero() {
  let n = await q1('select * from wa_numero limit 1');
  if (!n) n = await q1(`insert into wa_numero (nome) values ('Wide') returning *`);
  return n;
}

const webhook = (segredo: string) => `${process.env.APP_INTERNAL_URL || 'http://hub-app:3000'}/v1/wa/webhook/${segredo}`;
void urlPublica;

/**
 * Número que o chat usa: o de Configurações › WhatsApp (Evolution ou Z-API externo), se estiver preenchido;
 * senão o número por QR code do próprio Hub.
 */
export async function fonte(): Promise<{ externo: true; provedor: 'evolution' | 'zapi'; cfg: ConfigWhatsapp } | { externo: false }> {
  const c = await lerConfig<ConfigWhatsapp>('whatsapp');
  if (c.url && c.token && c.instancia) return { externo: true, provedor: c.provedor === 'zapi' ? 'zapi' : 'evolution', cfg: c };
  return { externo: false };
}

const urlWebhookPublico = (segredo: string) => `${urlPublica()}/v1/wa/webhook/${segredo}`;
const EVENTOS = ['MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'MESSAGES_DELETE', 'CONNECTION_UPDATE'];

async function evoExterno<T = any>(cfg: ConfigWhatsapp, caminho: string, init: { method?: string; body?: unknown } = {}): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = await fetch(`${cfg.url!.replace(/\/$/, '')}${caminho}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { apikey: cfg.token!, 'content-type': 'application/json' },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const t = await r.text();
  const j = t ? JSON.parse(t) : {};
  if (!r.ok) throw new ErroCanal(`Evolution (${r.status}): ${JSON.stringify(j?.response?.message ?? j?.message ?? t).slice(0, 200)}`);
  return j as T;
}

/** Estado do número externo + para onde o webhook dele aponta hoje. */
async function estadoExterno(f: { provedor: 'evolution' | 'zapi'; cfg: ConfigWhatsapp }) {
  const n = await numero();
  const nosso = urlWebhookPublico(n.segredo);
  if (f.provedor === 'zapi') {
    return { instalado: true, externo: true, provedor: 'zapi', instancia: f.cfg.instancia, servidor: 'Z-API', estado: 'open', qr: null, telefone: null, nomePerfil: null, webhookAtual: null, webhookNosso: nosso, recebendo: !!n.conectado_em };
  }
  const inst = encodeURIComponent(f.cfg.instancia!);
  const st = await evoExterno<{ instance?: { state?: string } }>(f.cfg, `/instance/connectionState/${inst}`);
  const estado = st.instance?.state ?? 'close';
  let telefone: string | null = null;
  let nomePerfil: string | null = null;
  let qr: string | null = null;
  if (estado === 'open') {
    const l = await evoExterno<Record<string, any>[]>(f.cfg, `/instance/fetchInstances?instanceName=${inst}`).catch(() => []); // eslint-disable-line @typescript-eslint/no-explicit-any
    const x = Array.isArray(l) ? l[0] : undefined;
    const jid: string = x?.ownerJid ?? x?.instance?.owner ?? '';
    telefone = jid ? jid.split('@')[0].replace(/\D/g, '') : null;
    nomePerfil = x?.profileName ?? x?.instance?.profileName ?? null;
  } else {
    qr = (await evoExterno<{ base64?: string }>(f.cfg, `/instance/connect/${inst}`).catch(() => ({ base64: undefined }))).base64 ?? null;
  }
  const wh = await evoExterno<{ url?: string; enabled?: boolean }>(f.cfg, `/webhook/find/${inst}`).catch(() => null);
  const atual = wh?.enabled ? wh.url ?? null : null;
  if (estado === 'open') await q(`update wa_numero set estado='open', telefone=coalesce($2, telefone), nome_perfil=coalesce($3, nome_perfil) where id=$1`, [n.id, telefone, nomePerfil]);
  else await q(`update wa_numero set estado=$2 where id=$1`, [n.id, estado]);
  return { instalado: true, externo: true, provedor: 'evolution', instancia: f.cfg.instancia, servidor: f.cfg.url, estado, qr, telefone, nomePerfil, webhookAtual: atual, webhookNosso: nosso, recebendo: atual === nosso };
}

/** Passa a mandar as mensagens do número externo para o Hub (substitui o webhook atual da instância). */
export async function ligarWebhookExterno() {
  const f = await fonte();
  if (!f.externo) throw new ErroCanal('Não há número externo configurado.');
  const n = await numero();
  if (f.provedor === 'zapi') throw new ErroCanal('Na Z-API, cole este endereço em "Ao receber" no painel da Z-API: ' + urlWebhookPublico(n.segredo));
  await evoExterno(f.cfg, `/webhook/set/${encodeURIComponent(f.cfg.instancia!)}`, { body: { webhook: { enabled: true, url: urlWebhookPublico(n.segredo), byEvents: false, base64: false, events: EVENTOS } } });
  await q('update wa_numero set conectado_em=now() where id=$1', [n.id]);
  return estadoNumero();
}

export async function conectar() {
  if ((await fonte()).externo) return estadoNumero();
  const n = await numero();
  if (!evolutionDisponivel()) throw new ErroCanal('O WhatsApp por QR code não está instalado neste servidor.');
  try {
    await criarInstancia(n.id, webhook(n.segredo));
  } catch (e) {
    if (!/already|exist|em uso|in use/i.test((e as Error).message)) throw e;
    await atualizarInstancia(n.id, webhook(n.segredo)).catch(() => undefined);
  }
  return estadoNumero();
}

export async function estadoNumero() {
  const f = await fonte();
  if (f.externo) {
    try {
      return await estadoExterno(f);
    } catch (err) {
      // Falha momentânea ao consultar o servidor: mantém o último estado conhecido em vez de mostrar "desconectado".
      const n = await numero();
      return { instalado: true, externo: true, provedor: f.provedor, instancia: f.cfg.instancia, servidor: f.cfg.url, estado: n.estado === 'open' ? 'open' : 'verificando', qr: null, telefone: n.telefone, nomePerfil: n.nome_perfil, erro: (err as Error).message };
    }
  }
  const n = await numero();
  if (!evolutionDisponivel()) return { instalado: false, estado: 'close', qr: null, telefone: null, nomePerfil: null };
  try {
    const e = await estadoEvo(n.id);
    if (e.estado === 'open' && (n.estado !== 'open' || n.telefone !== e.telefone)) {
      await q(`update wa_numero set estado='open', telefone=$2, nome_perfil=$3, conectado_em=now() where id=$1`, [n.id, e.telefone, e.nomePerfil]);
      await atualizarInstancia(n.id, webhook(n.segredo)).catch(() => undefined);
    } else if (e.estado !== 'open' && n.estado === 'open') {
      await q(`update wa_numero set estado=$2 where id=$1`, [n.id, e.estado]);
    }
    return { instalado: true, ...e, telefone: e.telefone ?? n.telefone };
  } catch (err) {
    return { instalado: true, estado: 'close', qr: null, telefone: n.telefone, nomePerfil: n.nome_perfil, erro: (err as Error).message };
  }
}

export async function conexao() {
  const f = await fonte();
  if (f.externo) {
    if (f.provedor === 'zapi') return abrirConexao('zapi', { instancia: f.cfg.instancia!, token: f.cfg.token!, clientToken: f.cfg.clientToken ?? '' });
    return conexaoEvolution({ url: f.cfg.url!, instancia: f.cfg.instancia!, chave: f.cfg.token! });
  }
  const n = await numero();
  return conexaoEvolution(configInterna(n.id));
}

/** Lê o corpo do webhook conforme o provedor em uso. */
export async function lerWebhook(corpo: unknown): Promise<Lido> {
  const f = await fonte();
  return f.externo && f.provedor === 'zapi' ? lerZApi(corpo) : lerEvolution(corpo);
}

/** Acha (ou cria) a conversa do telefone e liga ao contato/cliente ou lead. */
export async function garantirConversa(telefone: string, nome: string | null, criarLead = true) {
  const tel = so(telefone);
  let c = await q1('select * from wa_conversas where telefone=$1', [tel]);
  if (!c) {
    const f = fim8(tel);
    const contato = await q1(`select id, cliente_id, nome from contatos where right(regexp_replace(coalesce(telefone,''),'\\D','','g'),8)=$1 limit 1`, [f]);
    const cliente = contato ? null : await q1(`select id from clientes where right(regexp_replace(coalesce(telefone,''),'\\D','','g'),8)=$1 or right(regexp_replace(coalesce(whatsapp_aprovacao,''),'\\D','','g'),8)=$1 limit 1`, [f]);
    let lead = await q1(`select id from leads where right(regexp_replace(coalesce(telefone,''),'\\D','','g'),8)=$1 order by atualizado_em desc limit 1`, [f]);
    if (!contato && !cliente && !lead && criarLead) {
      lead = await q1(`insert into leads (nome, telefone, origem, etapa, observacoes) values ($1,$2,'whatsapp','novo','Chegou pelo WhatsApp da Wide') returning id`, [nome || `+${tel}`, tel]);
      await avisarWide('Lead novo no WhatsApp 🟢', `${nome ?? ''} +${tel}`).catch(() => undefined);
    }
    c = await q1(
      `insert into wa_conversas (telefone, nome, lead_id, cliente_id, contato_id) values ($1,$2,$3,$4,$5) on conflict (telefone) do update set nome=coalesce(wa_conversas.nome, excluded.nome) returning *`,
      [tel, contato?.nome ?? nome, lead?.id ?? null, contato?.cliente_id ?? cliente?.id ?? null, contato?.id ?? null],
    );
  } else if (nome && !c.nome) {
    await q('update wa_conversas set nome=$2 where id=$1', [c.id, nome]);
  }
  return c;
}

/** Conversa de grupo: não vira lead; o nome vem do servidor do WhatsApp. */
export async function garantirGrupo(id: string, jid: string) {
  let c = await q1('select * from wa_conversas where telefone=$1', [id]);
  if (!c) c = await q1(`insert into wa_conversas (telefone, jid, grupo, ia_ignorar) values ($1,$2,true,true) on conflict (telefone) do update set grupo=true returning *`, [id, jid]);
  if (!c.nome) {
    const nome = await nomeDoGrupo(jid).catch(() => null);
    if (nome) { await q('update wa_conversas set nome=$2 where id=$1', [c.id, nome]); c.nome = nome; }
  }
  return c;
}

async function nomeDoGrupo(jid: string) {
  const f = await fonte();
  let url: string, inst: string, chave: string;
  if (f.externo) {
    if (f.provedor !== 'evolution') return null;
    url = f.cfg.url!; inst = f.cfg.instancia!; chave = f.cfg.token!;
  } else {
    const n = await numero();
    const c = configInterna(n.id);
    url = c.url; inst = c.instancia; chave = c.chave;
  }
  const r = await fetch(`${url.replace(/\/$/, '')}/group/findGroupInfos/${encodeURIComponent(inst)}?groupJid=${encodeURIComponent(jid)}`, { headers: { apikey: chave }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) return null;
  const j = (await r.json()) as { subject?: string };
  return j.subject?.slice(0, 120) || null;
}

/** Webhook do Evolution: mensagens, status, reações e apagadas. */
export async function receber(lido: Lido) {
  for (const m of lido.mensagens) {
    if (!m.telefone) continue;
    const conv = m.grupo ? await garantirGrupo(m.telefone, m.jid!) : await garantirConversa(m.telefone, m.minha ? null : m.nome, !m.minha);
    if (m.jid && m.jid !== conv.jid) await q('update wa_conversas set jid=$2 where id=$1', [conv.id, m.jid]);
    let caminho: string | null = null;
    let mime: string | null = m.midia?.mime ?? null;
    if (m.midia) {
      try {
        const cx = await conexao();
        const b = await cx.baixarMidia(m.midia.ref);
        mime = b.mime;
        caminho = salvarMidia(b.conteudo, b.mime, m.midia.nome);
      } catch { /* mídia indisponível: fica só o tipo */ }
    }
    const ins = await q1(
      `insert into wa_mensagens (conversa_id, id_externo, minha, tipo, texto, midia_ref, midia_caminho, midia_mime, midia_nome, status, cita_id_externo, quando, autor)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (id_externo) do nothing returning id`,
      [conv.id, m.idExterno, m.minha, m.tipo, m.texto, m.midia?.ref ?? null, caminho, mime, m.midia?.nome ?? null, m.minha ? 'enviada' : 'recebida', m.citaIdExterno ?? null, m.quando, m.minha ? 'celular' : m.autorGrupo ?? null],
    );
    if (!ins) continue;
    const previa = m.texto ?? `[${m.tipo}]`;
    await q(
      `update wa_conversas set ultima_em=greatest(coalesce(ultima_em,$2),$2), ultima_previa=$3, arquivada=false,
         nao_lidas=nao_lidas + case when $4 then 0 else 1 end, ultima_entrada_em=case when $4 then ultima_entrada_em else $2 end where id=$1`,
      [conv.id, m.quando, previa.slice(0, 140), m.minha],
    );
    if (!m.minha && conv.lead_id) await q('update leads set atualizado_em=now() where id=$1', [conv.lead_id]);
    if (!m.minha && !m.grupo) agendarTriagem(conv.id);
  }
  for (const s of lido.status) await q('update wa_mensagens set status=$2, erro=$3 where id_externo=$1', [s.idExterno, s.status, s.erro ?? null]);
  for (const r of lido.reacoes) await q(`update wa_mensagens set reacoes = (select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(reacoes) x where (x->>'minha')::boolean <> $3) || case when $2='' then '[]'::jsonb else jsonb_build_array(jsonb_build_object('emoji',$2::text,'minha',$3::boolean)) end where id_externo=$1`, [r.idExterno, r.emoji, r.minha]);
  for (const a of lido.apagadas) await q('update wa_mensagens set apagada=true where id_externo=$1', [a]);
}

/** Envia pelo número da Wide e grava na conversa. */
export async function enviar(conversaId: string, m: Omit<MensagemSaida, 'para'>, autor: string) {
  const conv = await q1('select * from wa_conversas where id=$1', [conversaId]);
  if (!conv) throw new ErroCanal('Conversa não encontrada.');
  const cx = await conexao();
  let caminho: string | null = null;
  if (m.midia) caminho = salvarMidia(m.midia.conteudo, m.midia.mime, m.midia.nome);
  const r = await cx.enviar({ ...m, para: conv.grupo ? `${conv.telefone}@g.us` : conv.telefone });
  await q(
    `insert into wa_mensagens (conversa_id, id_externo, minha, tipo, texto, midia_caminho, midia_mime, midia_nome, status, cita_id_externo, autor) values ($1,$2,true,$3,$4,$5,$6,$7,'enviada',$8,$9) on conflict (id_externo) do nothing`,
    [conversaId, r.idExterno, m.tipo, m.texto ?? null, caminho, m.midia?.mime ?? null, m.midia?.nome ?? null, m.citar?.idExterno ?? null, autor],
  );
  await q('update wa_conversas set ultima_em=now(), ultima_previa=$2, nao_lidas=0 where id=$1', [conversaId, (m.texto ?? `[${m.tipo}]`).slice(0, 140)]);
  if (conv.cliente_id && !conv.grupo) await registrar(conv.cliente_id, 'whatsapp', `WhatsApp enviado: ${(m.texto ?? m.tipo).slice(0, 80)}`);
  return r;
}

/** Usado pelos avisos do Hub (códigos, links, faturas) quando o número da Wide está conectado. */
export async function enviarPeloHub(telefone: string, texto: string) {
  const f = await fonte();
  const n = await q1(`select estado from wa_numero limit 1`);
  if (!f.externo && (!n || n.estado !== 'open' || !evolutionDisponivel())) return null;
  const conv = await garantirConversa(telefone, null, false);
  await enviar(conv.id, { tipo: 'texto', texto }, 'Hub (automático)');
  return true;
}

export { tipoPorMime };
