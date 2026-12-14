import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { q, q1 } from '../../db/conexao';
import { ErroCanal, lerEvolution, MensagemEntrada } from './canais';
import { configInterna } from './evolution';
import { salvarMidia } from './midia';
import { conexao, fonte, garantirConversa, numero, so } from './whatsapp';

/**
 * Importar o histórico de UMA conversa para o chat do Hub.
 * 1) Do servidor do WhatsApp (Evolution): busca as mensagens que a instância já guardou desse número.
 * 2) Do arquivo "Exportar conversa" do celular (.txt ou .zip): para o que é mais antigo que a conexão.
 * As mensagens importadas não contam como não lidas e a IA de triagem não abre tópicos com elas.
 */

/** Variações do número no WhatsApp do Brasil (com e sem o 9 do celular). */
function variacoes(tel: string) {
  const t = so(tel).startsWith('55') ? so(tel) : `55${so(tel)}`;
  const v = new Set([t]);
  if (t.length === 13 && t[4] === '9') v.add(t.slice(0, 4) + t.slice(5));
  if (t.length === 12) v.add(`${t.slice(0, 4)}9${t.slice(4)}`);
  return [...v];
}

/** Conversa já existente com esse número (com ou sem o 9) ou uma nova. */
async function conversaDoNumero(tel: string, nome: string | null) {
  const vs = variacoes(tel);
  const ja = await q1('select * from wa_conversas where telefone = any($1) order by ultima_em desc nulls last limit 1', [vs]);
  return ja ?? (await garantirConversa(vs[0], nome, true));
}

export async function credenciais() {
  const f = await fonte();
  if (f.externo) {
    if (f.provedor === 'zapi') throw new ErroCanal('A Z-API não guarda o histórico das conversas. Use "Importar do arquivo" com a conversa exportada do celular.');
    return { url: f.cfg.url!.replace(/\/$/, ''), instancia: f.cfg.instancia!, chave: f.cfg.token! };
  }
  const n = await numero();
  const c = configInterna(n.id);
  return { url: c.url.replace(/\/$/, ''), instancia: c.instancia, chave: c.chave };
}

async function gravar(convId: string, ms: (MensagemEntrada & { quando: Date })[], baixar: boolean) {
  let novas = 0;
  let midias = 0;
  let ultima: { quando: Date; previa: string } | null = null;
  for (const m of ms) {
    let caminho: string | null = null;
    let mime: string | null = m.midia?.mime ?? null;
    // Baixa a mídia das 80 mais recentes (áudio e foto ajudam a entender a conversa); o resto fica só indicado.
    if (baixar && m.midia && midias < 80) {
      try {
        const b = await (await conexao()).baixarMidia(m.midia.ref);
        mime = b.mime;
        caminho = salvarMidia(b.conteudo, b.mime, m.midia.nome);
        midias++;
      } catch { /* mídia expirada no servidor: fica só o tipo */ }
    }
    const ins = await q1(
      `insert into wa_mensagens (conversa_id, id_externo, minha, tipo, texto, midia_ref, midia_caminho, midia_mime, midia_nome, status, cita_id_externo, quando, autor)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (id_externo) do nothing returning id`,
      [convId, m.idExterno, m.minha, m.tipo, m.texto, m.midia?.ref ?? null, caminho, mime, m.midia?.nome ?? null, m.minha ? 'lida' : 'recebida', m.citaIdExterno ?? null, m.quando, m.minha ? 'importada' : null],
    );
    if (!ins) continue;
    novas++;
    if (!ultima || m.quando > ultima.quando) ultima = { quando: m.quando, previa: m.texto ?? `[${m.tipo}]` };
  }
  if (ultima) {
    await q(`update wa_conversas set ultima_previa = case when ultima_em is null or ultima_em <= $2 then $3 else ultima_previa end,
      ultima_em = greatest(coalesce(ultima_em, $2), $2), ia_lido_ate = greatest(coalesce(ia_lido_ate, $2), $2) where id=$1`, [convId, ultima.quando, ultima.previa.slice(0, 140)]);
  }
  return novas;
}

/** Procura na lista de conversas do servidor o id "@lid" que corresponde ao número. */
async function acharLid(cr: { url: string; instancia: string; chave: string }, numeros: string[]) {
  const r = await fetch(`${cr.url}/chat/findChats/${encodeURIComponent(cr.instancia)}`, {
    method: 'POST', headers: { apikey: cr.chave, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(90_000),
  });
  if (!r.ok) return null;
  const lista = (await r.json()) as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  const alvo = new Set(numeros.map((n) => `${n}@s.whatsapp.net`));
  for (const c of Array.isArray(lista) ? lista : []) {
    const k = c?.lastMessage?.key ?? {};
    const alts = [k.remoteJidAlt, k.senderPn, c.remoteJidAlt, c.lastMessage?.senderPn].filter(Boolean);
    if (String(c.remoteJid ?? '').endsWith('@lid') && alts.some((a: string) => alvo.has(a))) return String(c.remoteJid);
  }
  return null;
}

/** Busca no servidor do WhatsApp as mensagens guardadas desse número. */
export async function importarDoServidor(telefone: string, nome: string | null, limite = 1000) {
  const cr = await credenciais();
  const conv = await conversaDoNumero(telefone, nome);
  // Onde procurar: o id da conversa visto nas mensagens (pode ser "@lid") e o número com e sem o 9.
  const vistos = await q(`select distinct midia_ref::jsonb->'key'->>'remoteJid' as jid from wa_mensagens where conversa_id=$1 and midia_ref like '{%'`, [conv.id]).catch(() => []);
  const jids = [...new Set([conv.jid, ...vistos.map((v) => v.jid), ...variacoes(conv.telefone).map((t) => `${t}@s.whatsapp.net`)].filter(Boolean) as string[])];
  // Contato que ainda não falou pelo Hub: descobre o id "@lid" na lista de conversas do servidor.
  if (!jids.some((j) => j.endsWith('@lid'))) {
    const lid = await acharLid(cr, variacoes(conv.telefone)).catch(() => null);
    if (lid) { jids.unshift(lid); await q('update wa_conversas set jid=$2 where id=$1 and jid is null', [conv.id, lid]); }
  }
  const registros: Record<string, any>[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const busca: Record<string, number> = {};
  for (const jid of jids) {
    busca[jid] = 0;
    for (let pagina = 1; registros.length < limite && pagina <= 50; pagina++) {
      const r = await fetch(`${cr.url}/chat/findMessages/${encodeURIComponent(cr.instancia)}`, {
        method: 'POST',
        headers: { apikey: cr.chave, 'content-type': 'application/json' },
        body: JSON.stringify({ where: { key: { remoteJid: jid } }, page: pagina, offset: 100 }),
        signal: AbortSignal.timeout(90_000),
      });
      if (!r.ok) {
        if (r.status === 404) throw new ErroCanal('O servidor do WhatsApp não tem a busca de histórico ligada.');
        throw new ErroCanal(`O servidor do WhatsApp recusou a busca (${r.status}).`);
      }
      const j = (await r.json()) as { messages?: { records?: Record<string, any>[]; pages?: number } } | Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
      const lote = (Array.isArray(j) ? j : j.messages?.records ?? []).filter((x) => (x?.key?.remoteJid ?? jid) === jid);
      busca[jid] += lote.length;
      // Conversa "@lid": garante o número de verdade para a leitura.
      for (const x of lote) if (x.key && !String(x.key.remoteJid).endsWith('@s.whatsapp.net')) x.key.remoteJidAlt = x.key.remoteJidAlt ?? `${conv.telefone}@s.whatsapp.net`;
      registros.push(...lote);
      const paginas = Array.isArray(j) ? 1 : j.messages?.pages ?? 1;
      if (!lote.length || pagina >= paginas) break;
    }
  }
  const lido = lerEvolution({ event: 'messages.upsert', data: registros });
  const unicas = [...new Map(lido.mensagens.map((m) => [m.idExterno, m])).values()];
  const ms = unicas.sort((a, b) => +a.quando - +b.quando).slice(-limite);
  const novas = await gravar(conv.id, ms.reverse(), true);
  return { conversaId: conv.id, encontradas: ms.length, importadas: novas, busca };
}

// ----------------------------------------------------------------- arquivo exportado do celular

// Android: "11/12/2026 14:03 - Nome: texto"   iPhone: "[11/12/2026, 14:03:22] Nome: texto"
const LINHA = /^‎?\[?(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\]?\s*(?:-\s*)?([^:]{1,80}?):\s([\s\S]*)$/;
const SISTEMA = /criptografia de ponta a ponta|end-to-end encrypted|mensagens temporárias|criou o grupo|mudou o número|changed their phone/i;

export async function importarDeArquivo(caminho: string, nomeArquivo: string, telefone: string, nomeContato: string | null) {
  let texto: string;
  if (/\.zip$/i.test(nomeArquivo)) {
    const run = promisify(execFile);
    const { stdout } = await run('unzip', ['-p', caminho, '*.txt'], { maxBuffer: 200 * 1024 * 1024 }).catch(() => ({ stdout: '' }));
    texto = stdout;
    if (!texto) throw new ErroCanal('Não achei o .txt da conversa dentro do .zip.');
  } else {
    texto = await readFile(caminho, 'utf8');
  }
  const conv = await conversaDoNumero(telefone, nomeContato);
  const n = await q1('select nome_perfil from wa_numero limit 1');
  const linhas = texto.replace(/\r/g, '').split('\n');
  const brutas: { quando: Date; autor: string; texto: string }[] = [];
  for (const l of linhas) {
    const m = LINHA.exec(l);
    if (m) {
      const [, d, mes, a, h, mi, s, autor, corpo] = m;
      const ano = a.length === 2 ? 2000 + Number(a) : Number(a);
      const quando = new Date(Date.UTC(ano, Number(mes) - 1, Number(d), Number(h) + 3, Number(mi), Number(s ?? 0))); // horário de Brasília
      brutas.push({ quando, autor: autor.replace(/‎/g, '').trim(), texto: corpo.replace(/‎/g, '') });
    } else if (brutas.length && l.trim()) {
      brutas[brutas.length - 1].texto += `\n${l.replace(/‎/g, '')}`;
    }
  }
  if (!brutas.length) throw new ErroCanal('Não reconheci o arquivo. Use "Exportar conversa" no WhatsApp do celular (sem ou com mídia) e envie o .txt ou o .zip.');
  // Quem é você no arquivo: "Você"/"You", o nome do seu perfil, ou quem não é o contato.
  const autores = [...new Set(brutas.map((b) => b.autor))];
  const eu = (a: string) => /^(você|voce|you)$/i.test(a) || (!!n?.nome_perfil && a.toLowerCase() === String(n.nome_perfil).toLowerCase());
  const contato = autores.find((a) => !eu(a) && (!nomeContato || a.toLowerCase().includes(nomeContato.toLowerCase().split(' ')[0]))) ?? autores.find((a) => !eu(a));
  const ms = brutas
    .filter((b) => !SISTEMA.test(b.texto))
    .map((b, i) => {
      const anexo = /<(mídia oculta|media omitted|arquivo de mídia oculto)>|\(arquivo anexado\)|anexado:/i.test(b.texto);
      const tipo = /\.(opus|ogg|m4a|mp3)\b/i.test(b.texto) ? 'audio' : /\.(jpe?g|png|webp)\b/i.test(b.texto) ? 'imagem' : /\.(mp4|mov)\b/i.test(b.texto) ? 'video' : anexo ? 'documento' : 'texto';
      return {
        telefone: conv.telefone,
        nome: null,
        idExterno: `arq-${conv.id.slice(0, 8)}-${+b.quando}-${i}`,
        minha: b.autor !== contato && (eu(b.autor) || autores.length <= 2),
        tipo,
        texto: tipo === 'texto' ? b.texto.trim() : `[${tipo === 'audio' ? 'áudio' : tipo} no arquivo] ${b.texto.trim()}`,
        quando: b.quando,
      } as MensagemEntrada & { quando: Date };
    });
  const novas = await gravar(conv.id, ms, false);
  return { conversaId: conv.id, encontradas: ms.length, importadas: novas, contato: contato ?? null };
}
