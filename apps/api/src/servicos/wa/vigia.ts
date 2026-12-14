import { q, q1 } from '../../db/conexao';
import { lerEvolution } from './canais';
import { credenciais } from './importar';
import { conexao, estadoNumero, numero, receber } from './whatsapp';

/**
 * Vigia do WhatsApp (roda sozinho, com ou sem alguém no Hub):
 * - a cada minuto confere a conexão; se caiu, pede para reconectar (a sessão salva volta sem QR);
 * - quando volta, e a cada 10 minutos, busca no servidor as mensagens que não chegaram pelo webhook
 *   (queda, Hub reiniciando em atualização) e grava as que faltam.
 */
let rodando = false;
/** Resumo da última conferência (para diagnóstico). */
export let ultimo = { conversasNoServidor: 0, comMovimento: 0, mensagensVistas: 0, exemplo: '' };
let volta = 0;

export function iniciarVigia() {
  if (process.env.AGENDADOR === '0') return;
  setTimeout(() => void passo(), 30_000);
  setInterval(() => void passo(), 60_000);
}

async function passo() {
  if (rodando) return;
  rodando = true;
  try {
    const n = await numero();
    const antes = n.estado;
    const e = (await estadoNumero()) as { estado?: string; externo?: boolean; provedor?: string };
    if (e.provedor === 'zapi') return;
    const agora = e.estado ?? 'close';
    if (agora === 'verificando') return; // servidor do WhatsApp não respondeu agora: confere no próximo minuto
    if (agora !== 'open') {
      if (antes === 'open' || !(await q1('select 1 from wa_quedas where voltou_em is null'))) await q('insert into wa_quedas (estado) values ($1)', [agora]);
      console.warn('[vigia] WhatsApp fora do ar:', agora);
      return;
    }
    const queda = await q1<{ id: number; caiu_em: Date }>('select id, caiu_em from wa_quedas where voltou_em is null order by id limit 1');
    volta++;
    if (queda) {
      const r = await recuperar(new Date(+queda.caiu_em - 5 * 60_000)).catch((err) => { console.error('[vigia] recuperar', err); return 0; });
      await q('update wa_quedas set voltou_em=now(), recuperadas=$2 where id=$1 or voltou_em is null', [queda.id, r]);
      console.warn(`[vigia] WhatsApp voltou; ${r} mensagem(ns) recuperada(s).`);
    } else if (volta % 10 === 1) {
      const desde = n.conferido_ate ? new Date(+new Date(n.conferido_ate) - 5 * 60_000) : new Date(Date.now() - 60 * 60_000);
      await recuperar(desde).catch((err) => console.error('[vigia] conferir', err));
    }
  } catch (err) {
    console.error('[vigia]', (err as Error).message);
  } finally {
    rodando = false;
  }
}

/** Busca no servidor do WhatsApp as conversas com movimento desde `desde` e grava as mensagens que faltam. */
export async function recuperar(desde: Date) {
  const inicio = new Date();
  const cr = await credenciais();
  const chamar = async (caminho: string, corpo: unknown) => {
    const r = await fetch(`${cr.url}${caminho}/${encodeURIComponent(cr.instancia)}`, {
      method: 'POST',
      headers: { apikey: cr.chave, 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) throw new Error(`${caminho} ${r.status}`);
    return r.json() as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const cx = await conexao();
  const comGrupos = cx.grupos ? await cx.grupos().catch(() => false) : false;
  const chats: any[] = await chamar('/chat/findChats', {}).catch(() => []); // eslint-disable-line @typescript-eslint/no-explicit-any
  const limite = +desde / 1000;
  const recentes = (Array.isArray(chats) ? chats : [])
    .filter((c) => {
      const jid = String(c.remoteJid ?? c.id ?? '');
      if (!jid || /@broadcast$|@newsletter$|status@/.test(jid)) return false;
      if (jid.endsWith('@g.us') && !comGrupos) return false;
      const t = Number(c.lastMessage?.messageTimestamp ?? 0) || +new Date(c.updatedAt ?? 0) / 1000;
      return t >= limite;
    })
    .slice(0, 80);
  // Conversas "@lid" já conhecidas: o número de verdade vem do Hub.
  const conhecidas = new Map((await q<{ jid: string; telefone: string }>('select jid, telefone from wa_conversas where jid is not null')).map((c) => [c.jid, c.telefone]));
  const antes = Number((await q1<{ n: string }>('select count(*) n from wa_mensagens'))?.n ?? 0);
  ultimo = { conversasNoServidor: Array.isArray(chats) ? chats.length : -1, comMovimento: recentes.length, mensagensVistas: 0, exemplo: Array.isArray(chats) && chats[0] ? Object.keys(chats[0]).join(',') : '' };
  for (const c of recentes) {
    const jid = String(c.remoteJid ?? c.id);
    const j = await chamar('/chat/findMessages', { where: { key: { remoteJid: jid } }, page: 1, offset: 50 }).catch(() => null);
    const regs: any[] = (Array.isArray(j) ? j : j?.messages?.records ?? []).filter((x: any) => (x?.key?.remoteJid ?? jid) === jid && Number(x?.messageTimestamp ?? 0) >= limite); // eslint-disable-line @typescript-eslint/no-explicit-any
    ultimo.mensagensVistas += regs.length;
    if (!regs.length) continue;
    const tel = conhecidas.get(jid);
    for (const x of regs) if (tel && x.key && jid.endsWith('@lid')) x.key.remoteJidAlt = x.key.remoteJidAlt ?? `${tel}@s.whatsapp.net`;
    regs.sort((a, b) => Number(a.messageTimestamp) - Number(b.messageTimestamp));
    await receber(lerEvolution({ event: 'messages.upsert', data: regs }));
  }
  const depois = Number((await q1<{ n: string }>('select count(*) n from wa_mensagens'))?.n ?? 0);
  await q('update wa_numero set conferido_ate=$1', [inicio]);
  return depois - antes;
}
