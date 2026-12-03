import { BadRequestException, Body, Controller, Get, Headers, Param, Post, UnauthorizedException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { q, q1, registrar } from '../db/conexao';
import { guardar, linkArquivo } from '../servicos/arquivos';
import { nomeMes } from '../servicos/clientes';
import { avisarWide, enviarEmail, enviarWhatsapp } from '../servicos/notificar';
import { jwt } from './auth';
import { decidirPost, linkPlano } from './conteudo.controller';
import { existe, Publico, validar } from './comum';
import { abrirChamado } from './suporte.controller';

/** Sessão do portal: contato de um cliente. */
async function contatoDoToken(auth?: string) {
  const token = String(auth ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new UnauthorizedException('Entre no portal.');
  let p: { sub: string; t: string };
  try {
    p = await jwt.verifyAsync(token);
  } catch {
    throw new UnauthorizedException('Sessão expirada. Entre de novo.');
  }
  if (p.t !== 'c') throw new UnauthorizedException('Entre no portal.');
  const c = await q1('select ct.*, cl.nome as cliente_nome from contatos ct join clientes cl on cl.id=ct.cliente_id where ct.id=$1 and ct.acesso_portal', [p.sub]);
  if (!c) throw new UnauthorizedException('Acesso ao portal desligado. Fale com a Wide.');
  return c as { id: string; cliente_id: string; nome: string; email: string; cliente_nome: string; aprova_conteudo: boolean; financeiro: boolean };
}

@Publico()
@Controller('portal')
export class PortalController {
  @Post('codigo')
  async codigo(@Body() body: unknown) {
    const { email } = validar(z.object({ email: z.string().email() }), body);
    const ct = await q1('select * from contatos where lower(email)=lower($1) and acesso_portal order by criado_em limit 1', [email.trim()]);
    // Mesma resposta exista ou não, para não revelar quem é cliente.
    if (!ct) return { ok: true };
    const recente = await q1(`select 1 from portal_codigos where contato_id=$1 and criado_em > now() - interval '50 seconds'`, [ct.id]);
    if (recente) throw new BadRequestException('Aguarde 1 minuto para pedir outro código.');
    const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await q(`insert into portal_codigos (contato_id, codigo_hash, expira_em) values ($1,$2, now() + interval '10 minutes')`, [ct.id, await bcrypt.hash(codigo, 8)]);
    const msg = `Seu código de acesso ao portal da Wide é ${codigo}. Vale por 10 minutos.`;
    await enviarEmail(ct.email, `Código de acesso: ${codigo}`, `<p>${msg}</p>`);
    if (ct.telefone) await enviarWhatsapp(ct.telefone, msg);
    return { ok: true };
  }

  @Post('entrar')
  async entrar(@Body() body: unknown) {
    const b = validar(z.object({ email: z.string().email(), codigo: z.string().length(6) }), body);
    const ct = await q1('select * from contatos where lower(email)=lower($1) and acesso_portal order by criado_em limit 1', [b.email.trim()]);
    const erro = new BadRequestException('Código incorreto ou expirado.');
    if (!ct) throw erro;
    const pc = await q1('select * from portal_codigos where contato_id=$1 and not usado and expira_em > now() order by criado_em desc limit 1', [ct.id]);
    if (!pc || pc.tentativas >= 5) throw erro;
    if (!(await bcrypt.compare(b.codigo, pc.codigo_hash))) {
      await q('update portal_codigos set tentativas=tentativas+1 where id=$1', [pc.id]);
      throw erro;
    }
    await q('update portal_codigos set usado=true where id=$1', [pc.id]);
    return { token: await jwt.signAsync({ sub: ct.id, t: 'c' }, { expiresIn: '30d' }) };
  }

  @Get('eu')
  async eu(@Headers('authorization') auth: string) {
    const c = await contatoDoToken(auth);
    const id = c.cliente_id;
    const [cliente, planos, aprovar, chamados, cobrancas, contratos, pedidos, projetos] = await Promise.all([
      q1('select nome, cor, marca from clientes where id=$1', [id]),
      q(`select id, mes, status, token, enviado_em, (select count(*) from conteudo_posts p where p.plano_id=pl.id) as posts from conteudo_planos pl where cliente_id=$1 and status<>'rascunho' order by mes desc limit 6`, [id]),
      q(`select p.id, p.titulo, p.data, p.formato, p.artes, p.legenda, p.status, p.link_aprovacao, pl.token as plano_token from conteudo_posts p left join conteudo_planos pl on pl.id=p.plano_id where p.cliente_id=$1 and p.status in ('aprovacao','ajuste') order by p.data`, [id]),
      q(`select id, numero, titulo, status, prioridade, criado_em, atualizado_em, token from chamados where cliente_id=$1 order by criado_em desc limit 30`, [id]),
      c.financeiro ? q(`select id, descricao, valor_centavos, vencimento, status, link_pagamento, pix_copia_cola, nfse_url, pago_em from cobrancas where cliente_id=$1 and status<>'cancelada' order by vencimento desc limit 24`, [id]) : Promise.resolve([]),
      q(`select id, numero, titulo, status, inicio, fim, token, assinado_em from contratos where cliente_id=$1 and status<>'rascunho' order by criado_em desc`, [id]),
      q(`select pm.id, pm.descricao, pm.prazo, pm.status, (select count(*) from arquivos a where a.pedido_id=pm.id) as arquivos from pedidos_material pm where cliente_id=$1 and status in ('pendente','recebido') order by prazo nulls last`, [id]),
      q(`select id, nome, status, prazo, entregue_em, (select count(*) from projeto_etapas e where e.projeto_id=p.id) as total, (select count(*) from projeto_etapas e where e.projeto_id=p.id and e.status='concluida') as feitas,
           (select json_agg(json_build_object('nome',nome,'status',status) order by ordem) from projeto_etapas e where e.projeto_id=p.id) as etapas from projetos p where cliente_id=$1 and status not in ('cancelado') order by criado_em desc`, [id]),
    ]);
    return {
      contato: { nome: c.nome, email: c.email, financeiro: c.financeiro, aprova_conteudo: c.aprova_conteudo },
      cliente,
      planos: planos.map((p) => ({ ...p, nome: nomeMes(p.mes), link: linkPlano(p.token) })),
      aprovar,
      chamados,
      cobrancas,
      contratos,
      pedidos,
      projetos,
    };
  }

  @Post('chamados')
  async novoChamado(@Headers('authorization') auth: string, @Body() body: unknown) {
    const c = await contatoDoToken(auth);
    const b = validar(z.object({ assunto: z.string().min(3).max(120), descricao: z.string().min(5).max(8000), urgente: z.boolean().default(false) }), body);
    const ch = await abrirChamado({ cliente_id: c.cliente_id, titulo: b.assunto, descricao: b.descricao, solicitante: c.nome, contato: c.email, origem: 'portal', prioridade: b.urgente ? 'urgente' : undefined });
    return { id: ch.id, numero: ch.numero, token: ch.token };
  }

  @Post('posts/:id/decidir')
  async decidir(@Headers('authorization') auth: string, @Param('id') id: string, @Body() body: unknown) {
    const c = await contatoDoToken(auth);
    const b = validar(z.object({ acao: z.enum(['aprovado', 'ajuste']), comentario: z.string().max(4000).nullish() }), body);
    existe(await q1(`select 1 from conteudo_posts where id=$1 and cliente_id=$2 and status in ('aprovacao','ajuste','aprovado')`, [id, c.cliente_id]), 'Post não encontrado.');
    const p = await decidirPost(id, b.acao, b.comentario ?? null, c.nome);
    await avisarWide(b.acao === 'aprovado' ? 'Arte aprovada ✅' : 'Ajuste pedido ✏️', `${c.cliente_nome} — ${p.titulo}${b.comentario ? `\n"${b.comentario}"` : ''}`);
    return { ok: true };
  }

  @Post('pedidos/:id/arquivo')
  async enviarMaterial(@Headers('authorization') auth: string, @Param('id') id: string, @Body() body: unknown) {
    const c = await contatoDoToken(auth);
    const b = validar(z.object({ nome: z.string().min(1), base64: z.string().min(1), tipo: z.string().optional() }), body);
    const pm = existe(await q1('select * from pedidos_material where id=$1 and cliente_id=$2', [id, c.cliente_id]), 'Pedido não encontrado.');
    const g = guardar(b.nome, b.base64);
    await q('insert into arquivos (cliente_id, pedido_id, nome, caminho, tipo, tamanho, enviado_por) values ($1,$2,$3,$4,$5,$6,$7)', [c.cliente_id, id, b.nome, g.caminho, b.tipo ?? null, g.tamanho, c.nome]);
    await q(`update pedidos_material set status='recebido' where id=$1 and status='pendente'`, [id]);
    await registrar(c.cliente_id, 'material', `${c.nome} enviou material: ${b.nome} (${pm.descricao})`);
    await avisarWide('Material recebido 📎', `${c.cliente_nome}: ${pm.descricao}`);
    return { ok: true };
  }

  // ------------------------------------------------------------ chamado por link (sem login)
  @Get('chamado/:token')
  async verChamado(@Param('token') token: string) {
    const ch = existe(await q1('select c.id, c.numero, c.titulo, c.status, c.criado_em, cl.nome as cliente from chamados c left join clientes cl on cl.id=c.cliente_id where c.token=$1', [token]), 'Chamado não encontrado.');
    const msgs = await q('select autor, nome, texto, em from chamado_mensagens where chamado_id=$1 and not interna order by em', [ch.id]);
    const arqs = await q('select id, nome, criado_em from arquivos where chamado_id=$1 order by criado_em', [ch.id]);
    return { ...ch, id: undefined, mensagens: msgs, arquivos: arqs.map((a) => ({ nome: a.nome, url: linkArquivo(a.id) })) };
  }

  @Post('chamado/:token/responder')
  async responderChamado(@Param('token') token: string, @Body() body: unknown) {
    const b = validar(z.object({ texto: z.string().min(1).max(8000), nome: z.string().max(80).nullish() }), body);
    const ch = existe(await q1('select * from chamados where token=$1', [token]), 'Chamado não encontrado.');
    if (ch.status === 'fechado') throw new BadRequestException('Chamado fechado. Abra um novo, por favor.');
    await q('insert into chamado_mensagens (chamado_id, autor, nome, texto) values ($1,$2,$3,$4)', [ch.id, 'cliente', b.nome ?? ch.solicitante, b.texto]);
    await q(`update chamados set status=case when status in ('aguardando_cliente','resolvido') then 'andamento' else status end, atualizado_em=now() where id=$1`, [ch.id]);
    await avisarWide(`Resposta no chamado #${ch.numero}`, b.texto.slice(0, 300));
    return { ok: true };
  }
}
