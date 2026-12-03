import { q, q1, registrar } from '../db/conexao';
import { cancelarCobranca, criarCobranca, emitirNfse, garantirCliente, statusAsaas, PagamentoAsaas, asaas } from './asaas';
import { avisarCliente, dataBR, nomeMes, reais } from './clientes';
import { ConfigAsaas, lerConfig } from './config';
import { avisarWide } from './notificar';

const hojeBR = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

/** Competência (AAAA-MM) e vencimento da próxima cobrança de uma recorrência. */
function proxima(dia: number, base: string) {
  const [a, m] = base.split('-').map(Number);
  return { competencia: `${a}-${String(m).padStart(2, '0')}`, vencimento: `${a}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}` };
}

/**
 * Gera as cobranças das recorrências ativas para o mês atual e o seguinte,
 * quando faltam "dias_antes" dias (padrão 10) para o vencimento.
 * Se o Asaas estiver configurado, cria lá e manda o link ao financeiro do cliente.
 */
export async function gerarRecorrencias() {
  const hoje = hojeBR();
  const recs = await q(`select * from recorrencias where ativa and inicio <= current_date + 40 and (fim is null or fim >= current_date)`);
  let criadas = 0;
  for (const r of recs) {
    for (const deslocamento of [0, 1]) {
      const d = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + deslocamento);
      const { competencia, vencimento } = proxima(r.dia_vencimento, d.toISOString().slice(0, 7));
      if (vencimento < r.inicio || (r.fim && vencimento > r.fim)) continue;
      const gerarEm = new Date(`${vencimento}T12:00:00Z`);
      gerarEm.setUTCDate(gerarEm.getUTCDate() - (r.dias_antes ?? 10));
      if (gerarEm.toISOString().slice(0, 10) > hoje) continue;
      if (vencimento < hoje) continue; // não cria cobrança já vencida
      if (r.parcelas_total) {
        const n = await q1('select count(*)::int as n from cobrancas where recorrencia_id=$1', [r.id]);
        if (n.n >= r.parcelas_total) continue;
      }
      const nova = await q1(
        `insert into cobrancas (cliente_id, contrato_id, recorrencia_id, competencia, descricao, valor_centavos, vencimento) values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (recorrencia_id, competencia) do nothing returning id`,
        [r.cliente_id, r.contrato_id, r.id, competencia, `${r.descricao} — ${nomeMes(competencia)}`, r.valor_centavos, vencimento],
      );
      if (!nova) continue;
      criadas++;
      await q('update recorrencias set ultima_competencia=$2 where id=$1', [r.id, competencia]);
      const asaasOk = (await lerConfig<ConfigAsaas>('asaas')).chave;
      if (asaasOk) await enviarAoAsaas(nova.id).catch((e) => registrar(r.cliente_id, 'financeiro', `Falha ao criar no Asaas: ${(e as Error).message}`));
    }
  }
  return { criadas };
}

/** Cria a cobrança no Asaas (Pix + boleto + cartão) e manda o link ao cliente. */
export async function enviarAoAsaas(cobrancaId: string, avisar = true) {
  const b = await q1('select b.*, c.nome, c.cnpj, c.email, c.telefone, c.asaas_customer_id from cobrancas b join clientes c on c.id=b.cliente_id where b.id=$1', [cobrancaId]);
  if (!b) throw new Error('Cobrança não encontrada.');
  if (b.asaas_id) return b;
  const customer = await garantirCliente({ id: b.cliente_id, nome: b.nome, cnpj: b.cnpj, email: b.email, telefone: b.telefone, asaas_customer_id: b.asaas_customer_id });
  if (!b.asaas_customer_id) await q('update clientes set asaas_customer_id=$2 where id=$1', [b.cliente_id, customer]);
  const venc = b.vencimento < hojeBR() ? hojeBR() : b.vencimento;
  const r = await criarCobranca(customer, b.valor_centavos, venc, b.descricao, b.id);
  await q(`update cobrancas set asaas_id=$2, link_pagamento=$3, pix_copia_cola=$4, status='enviada', vencimento=$5 where id=$1`, [cobrancaId, r.id, r.link, r.pix, venc]);
  if (avisar) {
    await avisarCliente(b.cliente_id, 'financeiro', `Fatura Wide — ${b.descricao}`, `Olá! Segue a fatura "${b.descricao}" no valor de ${reais(b.valor_centavos)}, com vencimento em ${dataBR(venc)}. Pode pagar por Pix, boleto ou cartão.`, r.link, 'Pagar');
  }
  await registrar(b.cliente_id, 'financeiro', `Cobrança enviada: ${b.descricao} (${reais(b.valor_centavos)})`, { tipo: 'cobrancas', id: cobrancaId });
  return r;
}

export async function cancelar(cobrancaId: string) {
  const b = await q1('select * from cobrancas where id=$1', [cobrancaId]);
  if (!b) throw new Error('Cobrança não encontrada.');
  if (b.asaas_id && b.status !== 'paga') await cancelarCobranca(b.asaas_id).catch(() => null);
  await q(`update cobrancas set status='cancelada' where id=$1`, [cobrancaId]);
  await registrar(b.cliente_id, 'financeiro', `Cobrança cancelada: ${b.descricao}`);
}

/** Pagamento confirmado (webhook do Asaas ou baixa manual). Emite a NFS-e se estiver ligado. */
export async function marcarPaga(cobrancaId: string, valorCentavos: number | null, data: string, forma?: string) {
  const b = await q1(`update cobrancas set status='paga', pago_em=$2, valor_pago_centavos=coalesce($3, valor_centavos), forma=coalesce($4, forma) where id=$1 and status<>'paga' returning *`, [cobrancaId, data, valorCentavos, forma ?? null]);
  if (!b) return;
  const cli = await q1('select nome, emitir_nfse from clientes where id=$1', [b.cliente_id]);
  await registrar(b.cliente_id, 'financeiro', `Pagamento recebido: ${b.descricao} (${reais(b.valor_pago_centavos)})`, { tipo: 'cobrancas', id: b.id });
  await avisarWide('Pagamento recebido 💰', `${cli?.nome}: ${b.descricao} — ${reais(b.valor_pago_centavos)}`);
  const cfg = await lerConfig<ConfigAsaas>('asaas');
  const rec = b.recorrencia_id ? await q1('select emitir_nfse from recorrencias where id=$1', [b.recorrencia_id]) : null;
  if (cfg.nfseAutomatica && cli?.emitir_nfse && (rec?.emitir_nfse ?? true) && b.asaas_id) await nfse(b.id).catch(() => null);
}

export async function nfse(cobrancaId: string) {
  const b = await q1('select * from cobrancas where id=$1', [cobrancaId]);
  if (!b?.asaas_id) throw new Error('A NFS-e sai pelo Asaas: envie a cobrança ao Asaas antes.');
  if (b.nfse_status === 'emitida' || b.nfse_status === 'agendada') return b;
  try {
    const n = await emitirNfse(b.asaas_id, b.valor_centavos, b.descricao, b.pago_em ?? hojeBR());
    await q(`update cobrancas set nfse_status='agendada', nfse_id=$2, nfse_url=$3, nfse_erro=null where id=$1`, [cobrancaId, n.id, n.pdfUrl ?? null]);
    await registrar(b.cliente_id, 'financeiro', `NFS-e solicitada: ${b.descricao}`);
  } catch (e) {
    await q(`update cobrancas set nfse_status='erro', nfse_erro=$2 where id=$1`, [cobrancaId, (e as Error).message]);
    throw e;
  }
}

/** Webhook do Asaas: pagamentos e notas. */
export async function webhookAsaas(evento: { event: string; payment?: PagamentoAsaas; invoice?: { id: string; status: string; pdfUrl?: string; payment?: string } }) {
  if (evento.payment) {
    const p = evento.payment;
    const b = await q1('select id, status from cobrancas where asaas_id=$1', [p.id]);
    if (!b) return { ignorado: true };
    const st = statusAsaas(p.status);
    if (st === 'paga') await marcarPaga(b.id, Math.round((p.value ?? 0) * 100), (p.clientPaymentDate || p.paymentDate || hojeBR()).slice(0, 10), p.billingType);
    else if (b.status !== 'paga') await q('update cobrancas set status=$2 where id=$1', [b.id, st]);
  }
  if (evento.invoice) {
    const i = evento.invoice;
    const map: Record<string, string> = { AUTHORIZED: 'emitida', SCHEDULED: 'agendada', ERROR: 'erro', CANCELED: 'cancelada', CANCELLED: 'cancelada' };
    if (map[i.status]) await q('update cobrancas set nfse_status=$2, nfse_url=coalesce($3, nfse_url) where nfse_id=$1', [i.id, map[i.status], i.pdfUrl ?? null]);
  }
  return { ok: true };
}

/** Confere no Asaas as cobranças em aberto (caso algum webhook tenha se perdido). */
export async function sincronizarAsaas() {
  const abertas = await q(`select id, asaas_id from cobrancas where asaas_id is not null and status in ('enviada','atrasada') limit 100`);
  for (const b of abertas) {
    const p = await asaas<PagamentoAsaas>(`/payments/${b.asaas_id}`).catch(() => null);
    if (p) await webhookAsaas({ event: 'SYNC', payment: p });
  }
}

/** Horas faturáveis ainda não cobradas viram uma cobrança. */
export async function faturarHoras(clienteId: string, vencimento: string) {
  const hs = await q(`select h.*, coalesce(h.valor_hora_centavos, (select valor_hora_centavos from contratos c where c.cliente_id=h.cliente_id and c.valor_hora_centavos is not null order by c.criado_em desc limit 1)) as vh from horas h where h.cliente_id=$1 and h.faturavel and h.cobranca_id is null`, [clienteId]);
  if (!hs.length) throw new Error('Não há horas faturáveis em aberto para este cliente.');
  const sem = hs.filter((h) => !h.vh);
  if (sem.length) throw new Error('Defina o valor da hora (no contrato do cliente ou no lançamento) antes de faturar.');
  const total = hs.reduce((a, h) => a + Math.round((h.minutos / 60) * h.vh), 0);
  const min = hs.reduce((a, h) => a + h.minutos, 0);
  const b = await q1('insert into cobrancas (cliente_id, descricao, valor_centavos, vencimento) values ($1,$2,$3,$4) returning id', [clienteId, `Horas de suporte/desenvolvimento (${(min / 60).toFixed(1).replace('.', ',')} h)`, total, vencimento]);
  await q('update horas set cobranca_id=$2 where id = any($1)', [hs.map((h) => h.id), b.id]);
  return b;
}

export async function atualizarAtrasadas() {
  await q(`update cobrancas set status='atrasada' where status in ('pendente','enviada') and vencimento < (now() at time zone 'America/Sao_Paulo')::date`);
}
