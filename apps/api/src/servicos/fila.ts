import { q } from '../db/conexao';
import { iaJson } from './ia';
import { Retrato } from './implantacao';

export type Prioridade = 'urgente' | 'importante' | 'circunstancial';
const ORDEM: Record<Prioridade, number> = { urgente: 0, importante: 1, circunstancial: 2 };

export interface ItemFila {
  id: string; // projeto_id|chave
  projeto_id: string;
  projeto: string;
  cliente: string | null;
  cliente_cor: string | null;
  chave: string;
  origem: 'sistema' | 'hub';
  grupo: string;
  titulo: string;
  descricao: string | null;
  detalhe: string | null;
  status: string;
  rotulo: string;
  valor: string;
  link: string | null;
  editavel: boolean;
  opcoes: { valor: string; rotulo: string }[];
  prioridade: Prioridade;
  motivo: string | null;
  manual: boolean;
  adiado_ate: string | null;
}

const OPC_HUB = [{ valor: 'pendente', rotulo: 'Falta' }, { valor: 'andamento', rotulo: 'Fazendo' }, { valor: 'pronto', rotulo: 'Pronto' }];
const ROT_HUB: Record<string, string> = { pendente: 'Falta', andamento: 'Fazendo', pronto: 'Pronto' };

/** Todas as pendências abertas, de todas as implantações ativas. */
async function coletar() {
  const ps = await q(`select p.id, p.nome, p.modulos, p.prazo, c.nome as cliente, c.cor as cliente_cor, pp.retrato
    from projetos p left join clientes c on c.id=p.cliente_id left join projeto_pontes pp on pp.projeto_id=p.id
    where p.status not in ('entregue','cancelado') order by p.prazo nulls last, p.nome`);
  const itens: Omit<ItemFila, 'prioridade' | 'motivo' | 'manual' | 'adiado_ate'>[] = [];
  for (const p of ps) {
    const base = { projeto_id: p.id, projeto: p.nome, cliente: p.cliente, cliente_cor: p.cliente_cor };
    const r = p.retrato as Retrato | null;
    for (const g of r?.grupos ?? []) {
      for (const i of g.itens) {
        if (i.status === 'ok' || i.status === 'na') continue;
        itens.push({ ...base, id: `${p.id}|sis:${i.chave}`, chave: `sis:${i.chave}`, origem: 'sistema', grupo: g.nome, titulo: i.titulo, descricao: i.descricao, detalhe: i.detalhe,
          status: i.status, rotulo: i.rotulo, valor: i.valor, link: i.link, editavel: i.editavel, opcoes: r!.opcoes });
      }
    }
    for (const m of (p.modulos ?? []) as { id: string; nome: string; status: string; grupo?: string | null; descricao?: string | null; obs?: string | null }[]) {
      if (m.status === 'pronto') continue;
      itens.push({ ...base, id: `${p.id}|hub:${m.id}`, chave: `hub:${m.id}`, origem: 'hub', grupo: m.grupo || 'Entregas da Wide', titulo: m.nome, descricao: m.descricao ?? null, detalhe: m.obs ?? null,
        status: m.status, rotulo: ROT_HUB[m.status] ?? m.status, valor: m.status, link: null, editavel: true, opcoes: OPC_HUB });
    }
  }
  return itens;
}

const URG = /nota|fiscal|nfc|nf-e|nfe|ncm|cfop|certificado|csc|virada|senha|token|seguran|backup|cópia|pagamento|pix|boleto|caixa|pdv|venda|estoque|contrato|jurídic|lgpd/i;
const CIRC = /opcional|logo|prêmio|indique|scorecard|painel de cada|notifica|desenvolvimento|futur|depois|melhoria|vitrine|marketing/i;

/** Classificação sem IA (reserva). */
function porRegra(i: { titulo: string; grupo: string; status: string; descricao: string | null }): { p: Prioridade; m: string } {
  const t = `${i.grupo} ${i.titulo} ${i.descricao ?? ''}`;
  if (i.status === 'opcional') return { p: 'circunstancial', m: 'Marcado como opcional no sistema.' };
  if (i.status === 'atencao') return { p: 'urgente', m: 'O sistema apontou problema nos dados.' };
  if (URG.test(t)) return { p: 'urgente', m: 'Mexe com nota, dinheiro, segurança ou a virada.' };
  if (CIRC.test(t)) return { p: 'circunstancial', m: 'Melhoria ou decisão que pode esperar.' };
  return { p: 'importante', m: 'Necessário para entregar, mas não trava a operação hoje.' };
}

const PROMPT = `Você organiza a fila de pendências de implantação de sistemas que a Wide Inteligência Comercial instala em lojas de clientes (ERP, PDV, CRM, notas fiscais, financeiro, cobrança, app, IA no WhatsApp).
Classifique cada pendência:
- "u" URGENTE: impede a loja de vender, emitir nota, receber, cobrar ou de fazer a virada do sistema antigo; risco fiscal, jurídico, financeiro ou de segurança; dado errado que já afeta a operação.
- "i" IMPORTANTE: necessário para o sistema funcionar bem e ser entregue completo, mas não trava a operação hoje.
- "c" CIRCUNSTANCIAL: opcional, melhoria, ajuste fino, ou que depende de uma ocasião/decisão futura.
Responda {"c":[{"n":<número>,"p":"u|i|c","m":"motivo em até 12 palavras"}]} com todos os números.`;

async function classificarIa(itens: { titulo: string; grupo: string; status: string; descricao: string | null; detalhe: string | null; projeto: string }[]) {
  const res = new Map<number, { p: Prioridade; m: string }>();
  const P: Record<string, Prioridade> = { u: 'urgente', i: 'importante', c: 'circunstancial' };
  const lotes: number[] = [];
  for (let ini = 0; ini < itens.length; ini += 30) lotes.push(ini);
  await Promise.all(lotes.map(async (ini) => {
    const lote = itens.slice(ini, ini + 30);
    const texto = lote.map((i, n) => `${n + 1}. [${i.projeto} › ${i.grupo}] ${i.titulo}${i.descricao ? ` — ${i.descricao}` : ''}${i.detalhe ? ` (${i.detalhe})` : ''} [situação: ${i.status}]`).join('\n');
    const r = await iaJson<{ c: { n: number; p: string; m: string }[] }>(PROMPT, texto, 3000);
    for (const x of r?.c ?? []) if (P[x.p] && x.n >= 1 && x.n <= lote.length) res.set(ini + x.n - 1, { p: P[x.p], m: String(x.m ?? '').slice(0, 160) });
  }));
  return res;
}

/** Classifica o que ainda não tem prioridade (ou tudo que não foi escolhido à mão, se refazer=true). */
async function classificarNovos(itens: Awaited<ReturnType<typeof coletar>>, refazer = false) {
  const ja = new Map((await q('select projeto_id, chave, manual from fila_prioridades')).map((r) => [`${r.projeto_id}|${r.chave}`, r.manual as boolean]));
  const novos = itens.filter((i) => (refazer ? ja.get(i.id) !== true : !ja.has(i.id)));
  if (!novos.length) return 0;
  const ia = await classificarIa(novos);
  for (const [n, i] of novos.entries()) {
    const c = ia.get(n) ?? porRegra(i);
    await q(`insert into fila_prioridades (projeto_id, chave, prioridade, motivo) values ($1,$2,$3,$4)
      on conflict (projeto_id, chave) do update set prioridade=excluded.prioridade, motivo=excluded.motivo, atualizado_em=now() where fila_prioridades.manual=false`,
      [i.projeto_id, i.chave, c.p, ia.has(n) ? c.m : `${c.m} (regra automática)`]);
  }
  return novos.length;
}

export async function montarFila(refazer = false) {
  const itens = await coletar();
  await classificarNovos(itens, refazer);
  const pr = new Map((await q(`select projeto_id, chave, prioridade, motivo, manual, to_char(adiado_ate,'YYYY-MM-DD') as adiado_ate from fila_prioridades`)).map((r) => [`${r.projeto_id}|${r.chave}`, r]));
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const fila: ItemFila[] = itens.map((i, n) => {
    const p = pr.get(i.id);
    return { ...i, prioridade: (p?.prioridade ?? porRegra(i).p) as Prioridade, motivo: p?.motivo ?? null, manual: !!p?.manual, adiado_ate: p?.adiado_ate && p.adiado_ate > hoje ? p.adiado_ate : null, _n: n } as ItemFila & { _n: number };
  });
  const peso = (s: string) => (s === 'atencao' ? 0 : s === 'andamento' ? 1 : s === 'opcional' ? 3 : 2);
  fila.sort((a, b) => Number(!!a.adiado_ate) - Number(!!b.adiado_ate) || ORDEM[a.prioridade] - ORDEM[b.prioridade] || peso(a.status) - peso(b.status) || (a as ItemFila & { _n: number })._n - (b as ItemFila & { _n: number })._n);
  const conta = (p: Prioridade) => fila.filter((i) => i.prioridade === p && !i.adiado_ate).length;
  return { itens: fila, totais: { urgente: conta('urgente'), importante: conta('importante'), circunstancial: conta('circunstancial'), adiadas: fila.filter((i) => i.adiado_ate).length } };
}

export async function priorizar(projetoId: string, chave: string, d: { prioridade?: Prioridade; adiar_dias?: number | null }) {
  if (d.prioridade) {
    await q(`insert into fila_prioridades (projeto_id, chave, prioridade, motivo, manual) values ($1,$2,$3,'Escolhido por você',true)
      on conflict (projeto_id, chave) do update set prioridade=$3, motivo='Escolhido por você', manual=true, atualizado_em=now()`, [projetoId, chave, d.prioridade]);
  }
  if (d.adiar_dias !== undefined) {
    await q(`update fila_prioridades set adiado_ate = case when $3::int is null then null else current_date + $3::int end, atualizado_em=now() where projeto_id=$1 and chave=$2`, [projetoId, chave, d.adiar_dias]);
  }
}

/** Grava uma classificação vinda de fora (Claude pelo MCP/Hub). Não sobrescreve o que você escolheu à mão. */
export async function gravarClassificacao(itens: { projeto_id: string; chave: string; prioridade: Prioridade; motivo?: string | null }[]) {
  for (const i of itens) {
    await q(`insert into fila_prioridades (projeto_id, chave, prioridade, motivo) values ($1,$2,$3,$4)
      on conflict (projeto_id, chave) do update set prioridade=excluded.prioridade, motivo=excluded.motivo, atualizado_em=now() where fila_prioridades.manual=false`,
      [i.projeto_id, i.chave, i.prioridade, i.motivo ?? null]);
  }
  return { gravados: itens.length };
}
