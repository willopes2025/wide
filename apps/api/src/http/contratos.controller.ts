import { BadRequestException, Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { createHash, randomInt } from 'node:crypto';
import { z } from 'zod';
import { q, q1, registrar, transacao } from '../db/conexao';
import { avisarCliente, dataBR, reais } from '../servicos/clientes';
import { ConfigEmpresa, lerConfig, urlPortal } from '../servicos/config';
import { avisarWide, enviarEmail, enviarWhatsapp } from '../servicos/notificar';
import { existe, Publico, so, validar } from './comum';

const CUSTOS: Record<string, string> = {
  wide: 'por conta da CONTRATADA (Wide)',
  cliente: 'por conta da CONTRATANTE, que paga diretamente aos fornecedores (hospedagem, APIs e serviços externos)',
  dividido: 'divididos entre as partes, conforme observação',
};

/** Preenche {{variaveis}} do modelo com os dados do contrato, do cliente e da Wide. */
export async function montarCorpo(contratoId: string, modelo?: string) {
  const ct = existe(await q1('select * from contratos where id=$1', [contratoId]));
  const cl = existe(await q1('select * from clientes where id=$1', [ct.cliente_id]));
  const w = await lerConfig<ConfigEmpresa>('empresa');
  const end = cl.endereco ?? {};
  const endereco = [end.logradouro, end.numero, end.complemento, end.bairro, end.cidade && `${end.cidade}/${end.uf ?? ''}`, end.cep && `CEP ${end.cep}`].filter(Boolean).join(', ');
  const servicos = ((ct.servicos ?? []) as { nome?: string; valor_centavos?: number; modelo?: string }[])
    .map((s, i) => `${i + 1}. ${s.nome ?? ''}${s.valor_centavos ? ` — ${reais(s.valor_centavos)}${s.modelo === 'mensal' ? '/mês' : ''}` : ''}`)
    .join('\n');
  const v: Record<string, string> = {
    'cliente.nome': cl.nome,
    'cliente.razao_social': cl.razao_social || cl.nome,
    'cliente.cnpj': cl.cnpj ? cl.cnpj.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : '—',
    'cliente.endereco': endereco || '—',
    'cliente.representante': (cl.socios?.[0]?.nome as string) || '—',
    'contrato.numero': String(ct.numero),
    'contrato.titulo': ct.titulo,
    'contrato.servicos': servicos || '—',
    'contrato.valor_mensal': reais(ct.valor_mensal_centavos),
    'contrato.valor_total': reais(ct.valor_total_centavos),
    'contrato.parcelas': ct.parcelas ? String(ct.parcelas) : '—',
    'contrato.dia_vencimento': ct.dia_vencimento ? String(ct.dia_vencimento) : '—',
    'contrato.inicio': dataBR(ct.inicio),
    'contrato.fim': dataBR(ct.fim),
    'contrato.meses_suporte': ct.meses_suporte ? String(ct.meses_suporte) : '—',
    'contrato.apos_fim': ct.apos_fim || '—',
    'contrato.valor_hora': reais(ct.valor_hora_centavos),
    'contrato.custos_externos': CUSTOS[ct.custos_externos] + (ct.custos_externos_obs ? ` (${ct.custos_externos_obs})` : ''),
    'wide.nome': w.nome || 'Wide Inteligência Comercial',
    'wide.cnpj': w.cnpj || '—',
    'wide.endereco': w.endereco || '—',
    'wide.representante': w.representante || 'William Lopes',
    cidade_foro: w.cidadeForo || 'Vila Velha/ES',
    data_hoje: dataBR(new Date().toISOString()),
  };
  const base = modelo ?? ct.corpo ?? '';
  return base.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m: string, k: string) => v[k] ?? m);
}

const hashTexto = (t: string) => createHash('sha256').update(t).digest('hex');

@Controller()
export class ContratosController {
  @Post('contratos/:id/gerar')
  async gerar(@Param('id') id: string, @Body() body: unknown) {
    const { modelo_id } = validar(z.object({ modelo_id: z.string().uuid() }), body);
    const m = existe(await q1('select * from contrato_modelos where id=$1', [modelo_id]), 'Modelo não encontrado.');
    const ct = existe(await q1('select status from contratos where id=$1', [id]));
    if (ct.status !== 'rascunho') throw new BadRequestException('Só dá para gerar o texto de contrato em rascunho.');
    const corpo = await montarCorpo(id, m.corpo);
    await q('update contratos set corpo=$2, modelo_id=$3 where id=$1', [id, corpo, modelo_id]);
    return { corpo };
  }

  /** Envia o link de assinatura ao cliente. A Wide já assina ao enviar. */
  @Post('contratos/:id/enviar')
  async enviar(@Param('id') id: string) {
    const ct = existe(await q1('select * from contratos where id=$1', [id]));
    if (!ct.corpo?.trim()) throw new BadRequestException('O contrato está sem texto. Gere pelo modelo ou escreva antes de enviar.');
    if (!['rascunho', 'aguardando_assinatura'].includes(ct.status)) throw new BadRequestException('Contrato já assinado ou encerrado.');
    const corpo = await montarCorpo(id);
    const w = await lerConfig<ConfigEmpresa>('empresa');
    await q(`update contratos set corpo=$2, status='aguardando_assinatura', enviado_em=now(), assinatura_wide=$3 where id=$1`, [
      id,
      corpo,
      JSON.stringify({ nome: w.representante || 'William Lopes', documento: w.cpfRepresentante ?? null, em: new Date().toISOString(), hash: hashTexto(corpo) }),
    ]);
    const link = `${urlPortal()}/portal/contrato/${ct.token}`;
    const r = await avisarCliente(ct.cliente_id, 'financeiro', `Contrato para assinatura: ${ct.titulo}`, `Olá! O contrato "${ct.titulo}" da Wide Inteligência Comercial está pronto para assinatura eletrônica. Abra o link, confira e assine com o código que vamos te enviar.`, link, 'Ler e assinar');
    await registrar(ct.cliente_id, 'contrato', `Contrato #${ct.numero} enviado para assinatura`, { tipo: 'contratos', id });
    return { link, ...r };
  }

  /** Encerrar / renovar. */
  @Post('contratos/:id/status')
  async status(@Param('id') id: string, @Body() body: unknown) {
    const { status } = validar(z.object({ status: z.enum(['ativo', 'encerrado', 'cancelado', 'rascunho']) }), body);
    const ct = existe(await q1('update contratos set status=$2 where id=$1 returning cliente_id, numero', [id, status]));
    if (status !== 'ativo') await q('update recorrencias set ativa=false, fim=coalesce(fim, current_date) where contrato_id=$1', [id]);
    await registrar(ct.cliente_id, 'contrato', `Contrato #${ct.numero} → ${status}`, { tipo: 'contratos', id });
    return { ok: true };
  }

  // ---------------------------------------------------------------- assinatura pública
  @Publico()
  @Get('publico/contrato/:token')
  async ver(@Param('token') token: string) {
    const ct = existe(await q1(`select c.*, cl.nome as cliente_nome, cl.razao_social from contratos c join clientes cl on cl.id=c.cliente_id where c.token=$1 and c.status<>'rascunho'`, [token]), 'Contrato não encontrado.');
    return {
      numero: ct.numero, titulo: ct.titulo, corpo: ct.corpo, status: ct.status, cliente: ct.razao_social || ct.cliente_nome,
      assinatura_cliente: ct.assinatura_cliente, assinatura_wide: ct.assinatura_wide, assinado_em: ct.assinado_em,
    };
  }

  /** Código de 6 dígitos para o e-mail e o WhatsApp do signatário. */
  @Publico()
  @Post('publico/contrato/:token/codigo')
  async codigo(@Param('token') token: string, @Body() body: unknown) {
    const b = validar(z.object({ email: z.string().email(), telefone: z.string().min(10) }), body);
    const ct = existe(await q1('select * from contratos where token=$1', [token]));
    if (ct.status !== 'aguardando_assinatura') throw new BadRequestException('Este contrato não está aguardando assinatura.');
    if (ct.codigo_expira && new Date(ct.codigo_expira).getTime() - 9 * 60_000 > Date.now()) throw new BadRequestException('Aguarde 1 minuto para pedir outro código.');
    const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await q(`update contratos set codigo_hash=$2, codigo_expira=now()+interval '10 minutes', codigo_tentativas=0 where id=$1`, [ct.id, await bcrypt.hash(codigo, 8)]);
    const msg = `Seu código para assinar o contrato #${ct.numero} da Wide é ${codigo}. Vale por 10 minutos.`;
    const e = await enviarEmail(b.email, `Código de assinatura: ${codigo}`, `<p>${msg}</p>`);
    const w = await enviarWhatsapp(so(b.telefone), msg);
    if (!e.ok && !w.ok) throw new BadRequestException('Não consegui enviar o código agora. Avise a Wide.');
    return { ok: true, email: e.ok, whatsapp: w.ok };
  }

  @Publico()
  @Post('publico/contrato/:token/assinar')
  async assinar(@Param('token') token: string, @Body() body: unknown, @Req() req: { ip?: string; headers: Record<string, string> }) {
    const b = validar(
      z.object({ nome: z.string().min(5), documento: z.string().min(11), email: z.string().email(), telefone: z.string().min(10), codigo: z.string().length(6), aceite: z.literal(true) }),
      body,
    );
    const ct = existe(await q1('select * from contratos where token=$1', [token]));
    if (ct.status !== 'aguardando_assinatura') throw new BadRequestException('Este contrato não está aguardando assinatura.');
    if (!ct.codigo_hash || new Date(ct.codigo_expira) < new Date()) throw new BadRequestException('Código expirado. Peça outro.');
    if (ct.codigo_tentativas >= 5) throw new BadRequestException('Muitas tentativas. Peça outro código.');
    if (!(await bcrypt.compare(b.codigo, ct.codigo_hash))) {
      await q('update contratos set codigo_tentativas=codigo_tentativas+1 where id=$1', [ct.id]);
      throw new BadRequestException('Código incorreto.');
    }
    const ip = String(req.headers['x-forwarded-for'] ?? req.ip ?? '').split(',')[0].trim();
    const assinatura = { nome: b.nome, documento: so(b.documento), email: b.email, telefone: so(b.telefone), ip, navegador: req.headers['user-agent'] ?? '', em: new Date().toISOString(), canal: 'codigo email+whatsapp', hash: hashTexto(ct.corpo ?? '') };
    await transacao(async (c) => {
      await q(`update contratos set status='ativo', assinatura_cliente=$2, assinado_em=now(), codigo_hash=null where id=$1`, [ct.id, JSON.stringify(assinatura)], c);
      // Mensalidade do contrato vira recorrência (gera as cobranças sozinha).
      if (ct.valor_mensal_centavos && !(await q1('select 1 from recorrencias where contrato_id=$1', [ct.id], c))) {
        await q(
          `insert into recorrencias (cliente_id, contrato_id, descricao, valor_centavos, dia_vencimento, inicio, fim, parcelas_total) values ($1,$2,$3,$4,$5,coalesce($6::date,current_date),$7,$8)`,
          [ct.cliente_id, ct.id, ct.titulo, ct.valor_mensal_centavos, ct.dia_vencimento ?? 10, ct.inicio, ct.fim, ct.parcelas],
          c,
        );
      }
      await q(`update clientes set status=case when status='encerrado' then 'ativo' else status end where id=$1`, [ct.cliente_id], c);
      await registrar(ct.cliente_id, 'contrato', `Contrato #${ct.numero} assinado por ${b.nome}`, { tipo: 'contratos', id: ct.id }, c);
    });
    await avisarWide('Contrato assinado ✍️', `#${ct.numero} ${ct.titulo}\nAssinado por ${b.nome}`);
    return { ok: true };
  }
}
