import { q, q1 } from '../db/conexao';
import { avisarWide } from './notificar';

/** Robôs que buscam o link para montar a prévia (WhatsApp, Instagram etc.) não contam como abertura. */
const ROBO = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|slack|discord|twitter|linkedin|skype|curl|wget|python|headless|lighthouse/i;

/** Uma nova abertura só conta depois de 30 min sem atividade do mesmo aparelho (recarregar a página não conta). */
const JANELA_MIN = 30;

export function lerAparelho(ua: string) {
  const dispositivo = /iPad|Tablet/i.test(ua) ? 'tablet' : /iPhone|Android.*Mobile|Mobile/i.test(ua) ? 'celular' : 'computador';
  const sistema = /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Android/i.test(ua) ? 'Android' : /Windows/i.test(ua) ? 'Windows' : /Mac OS X|Macintosh/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : 'outro';
  const navegador = /Instagram/i.test(ua) ? 'Instagram' : /FBAN|FBAV/i.test(ua) ? 'Facebook' : /Edg\//i.test(ua) ? 'Edge' : /SamsungBrowser/i.test(ua) ? 'Samsung' : /Firefox|FxiOS/i.test(ua) ? 'Firefox' : /Chrome|CriOS/i.test(ua) ? 'Chrome' : /Safari/i.test(ua) ? 'Safari' : 'outro';
  return { dispositivo, sistema, navegador };
}

const quando = (d = new Date()) =>
  d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Abertura (sem `visita`) ou batida de tempo na página (com `visita`). */
export async function registrarVisita(token: string, ip: string | undefined, ua: string, corpo: { visita?: string; segundos?: number }) {
  const p = await q1(
    `select p.id, p.titulo, p.visualizacoes, coalesce(c.nome, l.empresa, l.nome) as para
       from propostas p left join clientes c on c.id=p.cliente_id left join leads l on l.id=p.lead_id where p.token=$1`,
    [token],
  );
  if (!p) return null;
  if (corpo.visita) {
    if (!/^[0-9a-f-]{36}$/i.test(corpo.visita)) return { visita: null };
    const seg = Math.max(0, Math.min(Math.round(Number(corpo.segundos) || 0), 6 * 3600));
    await q('update proposta_visitas set segundos=greatest(segundos, $2), ultima_atividade_em=now() where id=$1 and proposta_id=$3', [corpo.visita, seg, p.id]);
    return { visita: corpo.visita };
  }
  if (!ua || ROBO.test(ua)) return { visita: null };
  const recente = await q1(
    `select id from proposta_visitas where proposta_id=$1 and ip is not distinct from $2 and user_agent is not distinct from $3
       and ultima_atividade_em > now() - ($4 || ' minutes')::interval order by aberta_em desc limit 1`,
    [p.id, ip ?? null, ua, String(JANELA_MIN)],
  );
  if (recente) {
    await q('update proposta_visitas set ultima_atividade_em=now() where id=$1', [recente.id]);
    return { visita: recente.id };
  }
  const a = lerAparelho(ua);
  const v = await q1(
    `insert into proposta_visitas (proposta_id, ip, user_agent, dispositivo, sistema, navegador) values ($1,$2,$3,$4,$5,$6) returning id`,
    [p.id, ip ?? null, ua.slice(0, 500), a.dispositivo, a.sistema, a.navegador],
  );
  await q(
    `update propostas set visualizacoes=visualizacoes+1, primeira_visualizacao_em=coalesce(primeira_visualizacao_em, now()), ultima_visualizacao_em=now() where id=$1`,
    [p.id],
  );
  const n = Number(p.visualizacoes ?? 0) + 1;
  void avisarWide(
    n === 1 ? 'Proposta aberta pela 1ª vez' : `Proposta aberta de novo (${n}ª vez)`,
    `${p.para ?? 'Cliente'} abriu "${p.titulo}"\n${quando()} · ${a.dispositivo} (${a.sistema}, ${a.navegador})`,
  ).catch(() => undefined);
  return { visita: v.id };
}

/** HTML da apresentação com o rastreio de abertura e o botão de resposta. */
export async function paginaApresentacao(token: string) {
  const r = await q1('select a.html from propostas p join proposta_apresentacoes a on a.proposta_id=p.id where p.token=$1', [token]);
  if (!r) return null;
  const t = JSON.stringify(token);
  const extra = `
<a href="/portal/proposta/${encodeURIComponent(token)}" style="position:fixed;right:18px;bottom:18px;z-index:9999;background:#C8102E;color:#fff;font:600 15px/1 Inter,Arial,sans-serif;padding:14px 20px;border-radius:999px;text-decoration:none;box-shadow:0 8px 24px rgba(0,0,0,.25)">Responder proposta</a>
<script>(function(){var T=${t};if(new URLSearchParams(location.search).has('previa'))return;var v=null,t0=Date.now(),u='/v1/publico/proposta/'+encodeURIComponent(T)+'/visita';
function env(b,sair){var s=JSON.stringify(b);if(sair&&navigator.sendBeacon){navigator.sendBeacon(u,new Blob([s],{type:'application/json'}));return}
fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:s,keepalive:true}).then(function(r){return r.json()}).then(function(j){if(j&&j.visita)v=j.visita}).catch(function(){})}
function bater(sair){if(v)env({visita:v,segundos:(Date.now()-t0)/1000},sair)}
env({});setInterval(function(){if(!document.hidden)bater(false)},15000);
addEventListener('pagehide',function(){bater(true)});document.addEventListener('visibilitychange',function(){if(document.hidden)bater(true)});})();</script>`;
  const html = String(r.html);
  return html.includes('</body>') ? html.replace(/<\/body>(?![\s\S]*<\/body>)/, `${extra}</body>`) : html + extra;
}

export const listarVisitas = (propostaId: string) =>
  q('select id, aberta_em, ultima_atividade_em, segundos, dispositivo, sistema, navegador from proposta_visitas where proposta_id=$1 order by aberta_em desc limit 200', [propostaId]);
