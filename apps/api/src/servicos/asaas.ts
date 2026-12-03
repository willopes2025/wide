import { BadRequestException } from '@nestjs/common';
import { ConfigAsaas, lerConfig } from './config';

/** Asaas da Wide: clientes, cobranças (Pix/boleto/cartão) e NFS-e. */
async function base() {
  const c = await lerConfig<ConfigAsaas>('asaas');
  if (!c.chave) throw new BadRequestException('Configure a chave do Asaas em Configurações › Asaas.');
  const url = c.ambiente === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
  return { c, url };
}

export async function asaas<T = any>(caminho: string, opcoes: { method?: string; body?: unknown } = {}): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { c, url } = await base();
  const r = await fetch(url + caminho, {
    method: opcoes.method ?? (opcoes.body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', access_token: c.chave!, 'user-agent': 'WideHub/1.0' },
    body: opcoes.body ? JSON.stringify(opcoes.body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const txt = await r.text();
  const j = txt ? JSON.parse(txt) : {};
  if (!r.ok) {
    const msg = j?.errors?.map((e: { description: string }) => e.description).join('; ') || `HTTP ${r.status}`;
    throw new BadRequestException(`Asaas: ${msg}`);
  }
  return j as T;
}

export async function testarAsaas() {
  const r = await asaas<{ name?: string; email?: string; walletId?: string }>('/myAccount');
  return { ok: true, conta: r.name ?? r.email, walletId: r.walletId };
}

export interface ClienteAsaas { id: string; nome: string; cnpj?: string | null; email?: string | null; telefone?: string | null; asaas_customer_id?: string | null }

/** Garante o cliente no Asaas (procura pelo CPF/CNPJ antes de criar). */
export async function garantirCliente(c: ClienteAsaas): Promise<string> {
  if (c.asaas_customer_id) return c.asaas_customer_id;
  if (c.cnpj) {
    const achou = await asaas<{ data: { id: string }[] }>(`/customers?cpfCnpj=${c.cnpj}`);
    if (achou.data?.[0]) return achou.data[0].id;
  }
  const r = await asaas<{ id: string }>('/customers', {
    body: { name: c.nome, cpfCnpj: c.cnpj || undefined, email: c.email || undefined, mobilePhone: c.telefone?.replace(/^55/, '') || undefined, externalReference: c.id, notificationDisabled: false },
  });
  return r.id;
}

export interface PagamentoAsaas { id: string; status: string; invoiceUrl: string; value: number; dueDate: string; billingType: string; paymentDate?: string; clientPaymentDate?: string; netValue?: number }

export async function criarCobranca(customer: string, valorCentavos: number, vencimento: string, descricao: string, ref: string) {
  const p = await asaas<PagamentoAsaas>('/payments', {
    body: { customer, billingType: 'UNDEFINED', value: valorCentavos / 100, dueDate: vencimento, description: descricao, externalReference: ref },
  });
  let pix: string | null = null;
  try {
    pix = (await asaas<{ payload: string }>(`/payments/${p.id}/pixQrCode`)).payload;
  } catch { /* Pix pode não estar liberado na conta */ }
  return { id: p.id, link: p.invoiceUrl, pix };
}

export async function cancelarCobranca(id: string) {
  await asaas(`/payments/${id}`, { method: 'DELETE' });
}

/** NFS-e ligada a um pagamento. Usa o serviço municipal configurado. */
export async function emitirNfse(pagamentoId: string, valorCentavos: number, descricao: string, data: string) {
  const { c } = await base();
  if (!c.servicoMunicipalId && !c.servicoMunicipalCodigo) throw new BadRequestException('Configure o serviço municipal da NFS-e em Configurações › Asaas.');
  return asaas<{ id: string; status: string; pdfUrl?: string }>('/invoices', {
    body: {
      payment: pagamentoId,
      serviceDescription: descricao,
      observations: 'Wide Inteligência Comercial',
      value: valorCentavos / 100,
      deductions: 0,
      effectiveDate: data,
      municipalServiceId: c.servicoMunicipalId || undefined,
      municipalServiceCode: c.servicoMunicipalCodigo || undefined,
      municipalServiceName: c.servicoDescricao || descricao,
      taxes: { retainIss: false, iss: c.issAliquota ?? 0, cofins: 0, csll: 0, inss: 0, ir: 0, pis: 0 },
    },
  });
}

export const statusAsaas = (s: string): 'pendente' | 'enviada' | 'paga' | 'atrasada' | 'cancelada' =>
  ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(s) ? 'paga' : s === 'OVERDUE' ? 'atrasada' : ['REFUNDED', 'DELETED'].includes(s) ? 'cancelada' : 'enviada';
