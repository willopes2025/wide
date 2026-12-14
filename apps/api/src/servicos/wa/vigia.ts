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

/** Busca no servidor do WhatsApp as mensagens desde `desde` e grava as que faltam (as que já estão no Hub são ignoradas). */
export async function recuperar(desde: Date) {
  const inicio = new Date();
  const cr = await credenciais();
  const cx = await conexao();
  const comGrupos = cx.grupos ? await cx.grupos().catch(() => false) : false;
  const conhecidas = new Map((await q<{ jid: string; telefone: string }>('select jid, telefone from wa_conversas where jid is not null')).map((c) => [c.jid, c.telefone]));
  const antes = Number((await q1<{ n: string }>('select count(*) n from wa_mensagens'))?.n ?? 0);
  const limite = +desde;
  const resumo = { conversasNoServidor: 0, comMovimento: 0, mensagensVistas: 0, exemplo: '' };
  const conversas = new Set<string>();
  const porPagina = 250;
  for (let pagina = 1; pagina <= 40; pagina++) {
    const r = await fetch(`${cr.url}/chat/findMessages/${encodeURIComponent(cr.instancia)}`, {
      method: 'POST',
      headers: { apikey: cr.chave, 'content-type': 'application/json' },
      body: JSON.stringify({ where: { messageTimestamp: { gte: desde.toISOString(), lte: new Date().toISOString() } }, page: pagina, offset: porPagina }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!r.ok) { resumo.exemplo = `findMessages ${r.status}`; break; }
    const j = (await r.json()) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    const bloco = j.messages ?? j;
    const registros: any[] = Array.isArray(bloco?.records) ? bloco.records : Array.isArray(bloco) ? bloco : []; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!registros.length) break;
    const regs = registros.filter((x) => {
      const jid = String(x?.key?.remoteJid ?? '');
      if (!jid || /@broadcast$|@newsletter$|status@/.test(jid)) return false;
      if (jid.endsWith('@g.us') && !comGrupos) return false;
      return Number(x.messageTimestamp ?? 0) * 1000 >= limite;
    });
    for (const x of regs) {
      const jid = String(x.key.remoteJid);
      conversas.add(jid);
      const tel = conhecidas.get(jid);
      if (tel && jid.endsWith('@lid')) x.key.remoteJidAlt = x.key.remoteJidAlt ?? `${tel}@s.whatsapp.net`;
    }
    resumo.mensagensVistas += regs.length;
    regs.sort((a, b) => Number(a.messageTimestamp) - Number(b.messageTimestamp));
    if (regs.length) await receber(lerEvolution({ event: 'messages.upsert', data: regs }));
    const total = Number(bloco?.pages ?? 0);
    if ((total && pagina >= total) || registros.length < porPagina) break;
  }
  resumo.comMovimento = conversas.size;
  ultimo = resumo;
  const depois = Number((await q1<{ n: string }>('select count(*) n from wa_mensagens'))?.n ?? 0);
  await q('update wa_numero set conferido_ate=$1', [inicio]);
  return depois - antes;
}
