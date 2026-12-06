import { q, q1 } from '../db/conexao';
import { abrirChamado } from '../http/suporte.controller';
import { avisarWide } from './notificar';

/**
 * Chamados abertos dentro do sistema do cliente (tela "Suporte da Wide"), pela mesma ponte da implantação:
 *  1. GET  <sistema>/hub/chamados  → chamados novos e mensagens novas da loja;
 *  2. o Hub cria o chamado (ou acrescenta as mensagens) aqui;
 *  3. POST <sistema>/hub/chamados/:id → devolve número, link, situação e as mensagens públicas.
 * Sistemas sem essa rota (404) ficam de fora sem erro.
 */
interface ChamadoSistema {
  id: string;
  token: string | null;
  assunto: string;
  descricao: string;
  categoria: string;
  urgente: boolean;
  solicitante: string | null;
  mensagensNovas: { id: string; nome: string | null; texto: string; em: string }[];
}

const CATEGORIAS = new Set(['erro', 'duvida', 'melhoria', 'financeiro', 'acesso', 'conteudo', 'outro']);
const ultima = new Map<string, number>();

async function chamar(url: string, chave: string, corpo?: unknown) {
  const r = await fetch(url, {
    method: corpo ? 'POST' : 'GET',
    headers: { 'x-hub-chave': chave, 'content-type': 'application/json', 'user-agent': 'HubWide/1.0' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  if (r.status === 404) return null;
  const t = await r.text();
  if (!r.ok) throw new Error(`${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

/** Endereço dos chamados a partir do endereço da implantação (…/hub/implantacao → …/hub/chamados). */
const urlChamados = (urlImplantacao: string) => (/\/implantacao\/?$/.test(urlImplantacao) ? urlImplantacao.replace(/\/implantacao\/?$/, '/chamados') : null);

export async function sincronizarChamados(projetoId: string) {
  const p = await q1('select pp.url, pp.chave, pr.cliente_id from projeto_pontes pp join projetos pr on pr.id=pp.projeto_id where pp.projeto_id=$1', [projetoId]);
  const base = p && urlChamados(p.url);
  if (!p || !base) return { novos: 0, mensagens: 0 };
  ultima.set(projetoId, Date.now());
  const r = (await chamar(base, p.chave)) as { sistema?: string; chamados: ChamadoSistema[] } | null;
  if (!r) return { novos: 0, mensagens: 0 };
  let novos = 0;
  let mensagens = 0;
  for (const c of r.chamados ?? []) {
    try {
      let ch = await q1('select * from chamados where externo_id=$1', [c.id]);
      if (!ch) {
        ch = await abrirChamado({
          cliente_id: p.cliente_id,
          projeto_id: projetoId,
          titulo: c.assunto.slice(0, 120),
          descricao: c.descricao,
          solicitante: c.solicitante ? `${c.solicitante} (${r.sistema ?? 'sistema'})` : (r.sistema ?? null),
          contato: null,
          origem: 'sistema',
          categoria: CATEGORIAS.has(c.categoria) ? c.categoria : 'duvida',
          prioridade: c.urgente ? 'urgente' : undefined,
        });
        await q('update chamados set externo_id=$2 where id=$1', [ch.id, c.id]);
        novos++;
      }
      for (const m of c.mensagensNovas ?? []) {
        await q('insert into chamado_mensagens (chamado_id, autor, nome, texto, em) values ($1,$2,$3,$4,$5)', [ch.id, 'cliente', m.nome, m.texto, m.em]);
        mensagens++;
      }
      if (c.mensagensNovas?.length) {
        await q(`update chamados set status=case when status in ('aguardando_cliente','resolvido') then 'andamento' else status end, atualizado_em=now() where id=$1`, [ch.id]);
        await avisarWide(`Resposta no chamado #${ch.numero}`, c.mensagensNovas.map((m) => m.texto).join('\n').slice(0, 300));
      }
      await devolver(base, p.chave, ch.id, c.id, (c.mensagensNovas ?? []).map((m) => m.id));
    } catch (e) {
      console.error('chamado do sistema', c.id, (e as Error).message);
    }
  }
  return { novos, mensagens };
}

async function devolver(base: string, chave: string, chamadoId: string, externoId: string, enviadas: string[]) {
  const ch = await q1('select numero, token, status from chamados where id=$1', [chamadoId]);
  const msgs = await q('select autor, nome, texto, em from chamado_mensagens where chamado_id=$1 and not interna order by em', [chamadoId]);
  await chamar(`${base}/${encodeURIComponent(externoId)}`, chave, {
    numero: ch.numero,
    token: ch.token,
    status: ch.status,
    mensagens: msgs.map((m) => ({ autor: m.autor === 'wide' ? 'wide' : 'cliente', nome: m.nome, texto: m.texto, em: new Date(m.em).toISOString() })),
    enviadas,
  });
}

/** Depois de responder ou mudar a situação aqui: manda já para o sistema do cliente. */
export async function devolverChamado(chamadoId: string) {
  const ch = await q1('select externo_id, projeto_id from chamados where id=$1', [chamadoId]);
  if (!ch?.externo_id || !ch.projeto_id) return;
  const p = await q1('select url, chave from projeto_pontes where projeto_id=$1', [ch.projeto_id]);
  const base = p && urlChamados(p.url);
  if (base) await devolver(base, p.chave, chamadoId, ch.externo_id, []);
}

/** O sistema avisou que tem chamado novo (sem segredo: só faz o Hub buscar pela ponte já cadastrada). */
export async function avisoDoSistema(url: string) {
  const p = await q1('select projeto_id from projeto_pontes where url=$1', [url.trim()]);
  if (!p) return { ok: false };
  if (Date.now() - (ultima.get(p.projeto_id) ?? 0) < 10_000) return { ok: true, adiado: true };
  void sincronizarChamados(p.projeto_id).catch((e) => console.error('aviso do sistema', (e as Error).message));
  return { ok: true };
}

export async function sincronizarTodos() {
  for (const p of await q('select projeto_id from projeto_pontes')) await sincronizarChamados(p.projeto_id).catch((e) => console.error('chamados', (e as Error).message));
}
