import { BadRequestException, Body, Controller, Get, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { q, q1, registrar } from '../db/conexao';
import { avisarCliente } from '../servicos/clientes';
import { ConfigEmpresa, lerConfig, urlPortal } from '../servicos/config';
import { triarChamado } from '../servicos/ia';
import { avisarWide } from '../servicos/notificar';
import { existe, Publico, so, validar } from './comum';

/** Prazo de primeira resposta, em horas, por prioridade (ajustável em Configurações › Empresa). */
const SLA_PADRAO: Record<string, number> = { urgente: 2, alta: 8, media: 24, baixa: 72 };
export async function prazoResposta(prioridade: string) {
  const c = await lerConfig<ConfigEmpresa>('empresa');
  const h = c.slaHoras?.[prioridade] ?? SLA_PADRAO[prioridade] ?? 24;
  return new Date(Date.now() + h * 3600_000).toISOString();
}

/** Acha o cliente pelo CNPJ, e-mail ou telefone de um contato. */
export async function acharCliente(chave?: string | null) {
  if (!chave) return null;
  const d = so(chave);
  if (d.length === 14) {
    const c = await q1('select id from clientes where cnpj=$1', [d]);
    if (c) return c.id as string;
  }
  if (chave.includes('@')) {
    const c = await q1('select cliente_id as id from contatos where lower(email)=lower($1) union select id from clientes where lower(email)=lower($1) limit 1', [chave.trim()]);
    if (c) return c.id as string;
  }
  if (d.length >= 10) {
    const fim = d.slice(-8);
    const c = await q1(`select cliente_id as id from contatos where regexp_replace(coalesce(telefone,''),'\\D','','g') like '%'||$1 union select id from clientes where regexp_replace(coalesce(telefone,''),'\\D','','g') like '%'||$1 or regexp_replace(coalesce(whatsapp_aprovacao,''),'\\D','','g') like '%'||$1 limit 1`, [fim]);
    if (c) return c.id as string;
  }
  return null;
}

export async function abrirChamado(d: { cliente_id?: string | null; titulo?: string; descricao: string; solicitante?: string | null; contato?: string | null; origem: string; categoria?: string; prioridade?: string; projeto_id?: string | null }) {
  let titulo = d.titulo;
  let categoria = d.categoria;
  let prioridade = d.prioridade;
  let origem = d.origem;
  if (!titulo || !categoria || !prioridade) {
    const t = await triarChamado(d.descricao);
    if (t) {
      titulo ||= t.titulo;
      categoria ||= t.categoria;
      prioridade ||= t.prioridade;
      if (origem === 'manual') origem = 'ia';
    }
  }
  titulo ||= d.descricao.slice(0, 70);
  categoria = ['erro', 'duvida', 'melhoria', 'financeiro', 'acesso', 'conteudo', 'outro'].includes(categoria ?? '') ? categoria : 'duvida';
  prioridade = ['baixa', 'media', 'alta', 'urgente'].includes(prioridade ?? '') ? prioridade : 'media';
  const ch = await q1(
    `insert into chamados (cliente_id, projeto_id, titulo, descricao, solicitante, contato, origem, categoria, prioridade, prazo_resposta) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
    [d.cliente_id ?? null, d.projeto_id ?? null, titulo, d.descricao, d.solicitante ?? null, d.contato ?? null, origem, categoria, prioridade, await prazoResposta(prioridade!)],
  );
  await q('insert into chamado_mensagens (chamado_id, autor, nome, texto) values ($1,$2,$3,$4)', [ch.id, d.origem === 'manual' ? 'wide' : 'cliente', d.solicitante ?? null, d.descricao]);
  await registrar(d.cliente_id, 'suporte', `Chamado #${ch.numero} aberto: ${titulo}`, { tipo: 'chamados', id: ch.id });
  if (d.origem !== 'manual') {
    const cli = d.cliente_id ? await q1('select nome from clientes where id=$1', [d.cliente_id]) : null;
    await avisarWide(`Chamado #${ch.numero} (${prioridade})`, `${cli?.nome ?? d.solicitante ?? 'Sem cliente'}: ${titulo}`);
  }
  return ch;
}

@Controller()
export class SuporteController {
  @Post('chamados/abrir')
  abrir(@Body() body: unknown) {
    const b = validar(
      z.object({ cliente_id: z.string().uuid().nullish(), projeto_id: z.string().uuid().nullish(), titulo: z.string().optional(), descricao: z.string().min(3), solicitante: z.string().nullish(), contato: z.string().nullish(), categoria: z.string().optional(), prioridade: z.string().optional(), origem: z.enum(['whatsapp', 'email', 'portal', 'manual', 'ia', 'api']).default('manual') }),
      body,
    );
    return abrirChamado(b);
  }

  /** Aviso dos sistemas dos clientes (Suporte da Wide): só faz o Hub buscar pela ponte já cadastrada. */
  @Publico()
  @Post('ponte/avisar')
  avisar(@Body() body: unknown) {
    const b = validar(z.object({ url: z.string().url().max(300) }), body);
    return import('../servicos/chamados-sistemas').then((m) => m.avisoDoSistema(b.url));
  }

  /** Entrada para outros sistemas (Widezap, e-mail, formulário do site) com x-api-key. */
  @Post('entrada/chamado')
  async entrada(@Body() body: unknown) {
    const b = validar(z.object({ texto: z.string().min(3), nome: z.string().nullish(), contato: z.string().nullish(), cliente: z.string().nullish(), origem: z.enum(['whatsapp', 'email', 'api']).default('api') }), body);
    const clienteId = (await acharCliente(b.cliente)) ?? (await acharCliente(b.contato));
    const ch = await abrirChamado({ cliente_id: clienteId, descricao: b.texto, solicitante: b.nome, contato: b.contato, origem: b.origem });
    return { numero: ch.numero, cliente_identificado: !!clienteId, acompanhar: `${urlPortal()}/portal/chamado/${ch.token}` };
  }

  @Get('chamados/:id/completo')
  async completo(@Param('id') id: string) {
    const ch = existe(await q1('select c.*, cl.nome as cliente_nome, cl.cor as cliente_cor from chamados c left join clientes cl on cl.id=c.cliente_id where c.id=$1', [id]));
    const [mensagens, horas, tarefas] = await Promise.all([
      q('select * from chamado_mensagens where chamado_id=$1 order by em', [id]),
      q('select * from horas where chamado_id=$1 order by data desc', [id]),
      q('select * from tarefas where chamado_id=$1 order by criado_em', [id]),
    ]);
    return { ...ch, mensagens, horas, tarefas };
  }

  @Post('chamados/:id/responder')
  async responder(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ texto: z.string().min(1), interna: z.boolean().default(false), status: z.enum(['aberto', 'andamento', 'aguardando_cliente', 'resolvido', 'fechado']).optional(), minutos: z.number().int().positive().optional(), faturavel: z.boolean().optional() }), body);
    const ch = existe(await q1('select * from chamados where id=$1', [id]));
    await q('insert into chamado_mensagens (chamado_id, autor, nome, texto, interna) values ($1,$2,$3,$4,$5)', [id, 'wide', 'Wide', b.texto, b.interna]);
    const status = b.status ?? (b.interna ? ch.status : ch.status === 'aberto' ? 'andamento' : ch.status);
    await q(
      `update chamados set status=$2, atualizado_em=now(), primeira_resposta_em=case when $3 then coalesce(primeira_resposta_em, now()) else primeira_resposta_em end,
       resolvido_em=case when $2 in ('resolvido','fechado') then coalesce(resolvido_em, now()) else null end where id=$1`,
      [id, status, !b.interna],
    );
    if (b.minutos && ch.cliente_id) await q('insert into horas (cliente_id, chamado_id, projeto_id, minutos, descricao, faturavel) values ($1,$2,$3,$4,$5,$6)', [ch.cliente_id, id, ch.projeto_id, b.minutos, `Chamado #${ch.numero}: ${ch.titulo}`, b.faturavel ?? false]);
    let envio = null;
    if (!b.interna && ch.cliente_id) {
      envio = await avisarCliente(ch.cliente_id, 'todos', `Chamado #${ch.numero}: ${ch.titulo}`, `Resposta da Wide no chamado #${ch.numero}:\n\n${b.texto}`, `${urlPortal()}/portal/chamado/${ch.token}`, 'Ver chamado');
    }
    if (status !== ch.status) await registrar(ch.cliente_id, 'suporte', `Chamado #${ch.numero} → ${status}`, { tipo: 'chamados', id });
    // Chamado aberto no sistema do cliente: a resposta e a situação aparecem lá na hora.
    if (ch.externo_id) await import('../servicos/chamados-sistemas').then((m) => m.devolverChamado(id)).catch((e) => console.error('devolver chamado', (e as Error).message));
    return { ok: true, envio };
  }

  @Post('chamados/:id/tarefa')
  async tarefa(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ titulo: z.string().min(1), prazo: z.string().nullish() }), body);
    const ch = existe(await q1('select cliente_id, projeto_id from chamados where id=$1', [id]));
    return q1('insert into tarefas (cliente_id, projeto_id, chamado_id, titulo, prazo, origem) values ($1,$2,$3,$4,$5,$6) returning *', [ch.cliente_id, ch.projeto_id, id, b.titulo, b.prazo ?? null, 'chamado']);
  }

  @Post('chamados/:id/cliente')
  async ligarCliente(@Param('id') id: string, @Body() body: unknown) {
    const { cliente_id } = validar(z.object({ cliente_id: z.string().uuid() }), body);
    const r = await q1('update chamados set cliente_id=$2 where id=$1 returning numero', [id, cliente_id]);
    if (!r) throw new BadRequestException('Chamado não encontrado.');
    return { ok: true };
  }
}
