import { q, q1, registrar } from '../db/conexao';

/** Formato comum (o mesmo que os sistemas dos clientes entregam em /hub/implantacao). */
export interface Passo {
  chave: string;
  titulo: string;
  descricao: string | null;
  status: 'ok' | 'andamento' | 'pendente' | 'atencao' | 'opcional' | 'na';
  rotulo: string;
  valor: string;
  detalhe: string | null;
  link: string | null;
  editavel: boolean;
  nota: string | null;
  por: string | null;
  em: string | null;
}
export interface Retrato {
  sistema: string;
  tela: string | null;
  feitos: number;
  total: number;
  grupos: { nome: string; dica: string | null; itens: Passo[] }[];
  opcoes: { valor: string; rotulo: string }[];
}

async function chamar(url: string, chave: string, caminho = '', corpo?: unknown) {
  const r = await fetch(`${url.replace(/\/$/, '')}${caminho}`, {
    method: corpo ? 'POST' : 'GET',
    headers: { 'x-hub-chave': chave, 'content-type': 'application/json', 'user-agent': 'HubWide/1.0' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const t = await r.text();
  let j: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { j = t ? JSON.parse(t) : null; } catch { /* resposta não-JSON */ }
  if (!r.ok) throw new Error(`${r.status}: ${String(j?.mensagem ?? j?.message ?? t).slice(0, 200)}`);
  return j;
}

/** Lê a implantação direto do sistema do cliente e guarda o retrato. Sem ponte, devolve null. */
export async function lerImplantacao(projetoId: string): Promise<{ retrato: Retrato | null; lido_em: string | null; erro: string | null; ponte: { url: string } | null }> {
  const p = await q1('select * from projeto_pontes where projeto_id=$1', [projetoId]);
  if (!p) return { retrato: null, lido_em: null, erro: null, ponte: null };
  try {
    const retrato = (await chamar(p.url, p.chave)) as Retrato;
    const antes = p.retrato as Retrato | null;
    await q('update projeto_pontes set retrato=$2, lido_em=now(), erro=null where projeto_id=$1', [projetoId, JSON.stringify(retrato)]);
    if (antes && retrato.feitos > antes.feitos) {
      const pr = await q1('select cliente_id, nome from projetos where id=$1', [projetoId]);
      if (pr) await registrar(pr.cliente_id, 'implantacao', `${pr.nome}: implantação em ${retrato.feitos} de ${retrato.total} itens`, { tipo: 'projetos', id: projetoId });
    }
    return { retrato, lido_em: new Date().toISOString(), erro: null, ponte: { url: p.url } };
  } catch (e) {
    const erro = (e as Error).message;
    await q('update projeto_pontes set erro=$2 where projeto_id=$1', [projetoId, erro]);
    return { retrato: p.retrato, lido_em: p.lido_em, erro, ponte: { url: p.url } };
  }
}

/** Marca um passo no sistema do cliente (vale lá e aqui) e relê. */
export async function marcarPasso(projetoId: string, chave: string, valor: string, nota?: string | null, por = 'Wide') {
  const p = await q1('select * from projeto_pontes where projeto_id=$1', [projetoId]);
  if (!p) throw new Error('Esta implantação não está ligada a um sistema.');
  await chamar(p.url, p.chave, `/${encodeURIComponent(chave)}`, { valor, nota, por });
  const pr = await q1('select cliente_id, nome from projetos where id=$1', [projetoId]);
  const passo = (p.retrato as Retrato | null)?.grupos.flatMap((g) => g.itens).find((i) => i.chave === chave);
  const rot = (p.retrato as Retrato | null)?.opcoes.find((o) => o.valor === valor)?.rotulo ?? valor;
  if (pr) await registrar(pr.cliente_id, 'implantacao', `${pr.nome}: "${passo?.titulo ?? chave}" → ${rot} (pelo Hub)`, { tipo: 'projetos', id: projetoId });
  return lerImplantacao(projetoId);
}

export async function ligarPonte(projetoId: string, url: string, chave?: string) {
  const atual = await q1('select chave from projeto_pontes where projeto_id=$1', [projetoId]);
  const k = chave?.trim() || atual?.chave;
  if (!k) throw new Error('Informe a chave (HUB_CHAVE do sistema).');
  await chamar(url, k); // confere antes de gravar
  await q(`insert into projeto_pontes (projeto_id, url, chave) values ($1,$2,$3) on conflict (projeto_id) do update set url=$2, chave=$3, erro=null`, [projetoId, url.trim(), k]);
  return lerImplantacao(projetoId);
}

export async function desligarPonte(projetoId: string) {
  await q('delete from projeto_pontes where projeto_id=$1', [projetoId]);
}

/** Atualiza todos os retratos (agendador). */
export async function lerTodas() {
  for (const p of await q('select projeto_id from projeto_pontes')) await lerImplantacao(p.projeto_id).catch(() => null);
}
