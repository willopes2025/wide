import { BadRequestException, Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { q, q1, registrar } from '../db/conexao';
import { guardar, linkArquivo, conferirLink, PASTA } from '../servicos/arquivos';
import { consultarCep, consultarCnpj } from '../servicos/cnpj';
import { urlPublica } from '../servicos/config';
import { abrir, selar } from '../servicos/segredo';
import { conferirSenha } from './auth';
import { existe, Publico, Sess, Sessao, so, validar } from './comum';

@Controller()
export class ClientesController {
  @Get('cnpj/:cnpj')
  cnpj(@Param('cnpj') cnpj: string) {
    const d = so(cnpj);
    if (d.length !== 14) throw new BadRequestException('CNPJ deve ter 14 dígitos.');
    return consultarCnpj(d);
  }

  @Get('cep/:cep')
  cep(@Param('cep') cep: string) {
    return consultarCep(cep);
  }

  /** Tudo do cliente numa tela só. */
  @Get('clientes/:id/ficha')
  async ficha(@Param('id') id: string) {
    const cliente = existe(await q1('select * from clientes where id=$1', [id]), 'Cliente não encontrado.');
    const [contatos, contratos, projetos, recorrencias, cobrancas, chamados, posts, planos, campanhas, saas, custos, cofre, atividades, tarefas, pedidos, horas] = await Promise.all([
      q('select * from contatos where cliente_id=$1 order by nome', [id]),
      q('select id, numero, titulo, tipo, status, valor_mensal_centavos, valor_total_centavos, inicio, fim, meses_suporte, apos_fim, custos_externos, assinado_em from contratos where cliente_id=$1 order by criado_em desc', [id]),
      q(`select p.*, (select count(*) from projeto_etapas e where e.projeto_id=p.id) as etapas_total, (select count(*) from projeto_etapas e where e.projeto_id=p.id and e.status='concluida') as etapas_feitas from projetos p where cliente_id=$1 order by criado_em desc`, [id]),
      q('select * from recorrencias where cliente_id=$1 order by ativa desc, dia_vencimento', [id]),
      q('select * from cobrancas where cliente_id=$1 order by vencimento desc limit 24', [id]),
      q(`select * from chamados where cliente_id=$1 order by criado_em desc limit 20`, [id]),
      q(`select * from conteudo_posts where cliente_id=$1 and data >= current_date - 7 order by data limit 40`, [id]),
      q('select * from conteudo_planos where cliente_id=$1 order by mes desc limit 6', [id]),
      q('select * from campanhas where cliente_id=$1 order by inicio desc nulls last', [id]),
      q('select * from saas_assinaturas where cliente_id=$1', [id]),
      q('select * from custos where cliente_id=$1 order by recorrente desc, data desc nulls last', [id]),
      q('select id, servico, url, usuario, observacoes, (senha_selada is not null) as tem_senha, ultimo_acesso_em from cofre where cliente_id=$1 order by servico', [id]),
      q('select * from atividades where cliente_id=$1 order by em desc limit 40', [id]),
      q(`select * from tarefas where cliente_id=$1 and status='aberta' order by prazo nulls last`, [id]),
      q(`select pm.*, (select count(*) from arquivos a where a.pedido_id=pm.id) as arquivos from pedidos_material pm where cliente_id=$1 order by criado_em desc limit 20`, [id]),
      q(`select coalesce(sum(minutos) filter (where date_trunc('month', data)=date_trunc('month', current_date)),0) as mes, coalesce(sum(minutos) filter (where faturavel and cobranca_id is null),0) as a_faturar from horas where cliente_id=$1`, [id]),
    ]);
    const receitaMensal = (recorrencias as { ativa: boolean; valor_centavos: number }[]).filter((r) => r.ativa).reduce((a, r) => a + r.valor_centavos, 0) + (saas as { status: string; valor_mensal_centavos: number }[]).filter((s) => s.status === 'ativa').reduce((a, s) => a + s.valor_mensal_centavos, 0);
    const custoMensal = (custos as { recorrente: boolean; quem_paga: string; valor_centavos: number }[]).filter((c) => c.recorrente && c.quem_paga === 'wide').reduce((a, c) => a + c.valor_centavos, 0);
    return { cliente, contatos, contratos, projetos, recorrencias, cobrancas, chamados, posts, planos, campanhas, saas, custos, cofre, atividades, tarefas, pedidos, horas: horas[0], margem: { receitaMensal, custoMensal, margem: receitaMensal - custoMensal } };
  }

  @Post('clientes/:id/nota')
  async nota(@Param('id') id: string, @Body() body: unknown) {
    const { texto } = validar(z.object({ texto: z.string().min(1) }), body);
    await registrar(id, 'nota', texto);
    return { ok: true };
  }

  // ------------------------------------------------------------ cofre de acessos
  @Post('cofre')
  async salvarCofre(@Body() body: unknown) {
    const b = validar(z.object({ id: z.string().uuid().optional(), cliente_id: z.string().uuid().nullable().optional(), servico: z.string().min(1), url: z.string().nullish(), usuario: z.string().nullish(), senha: z.string().nullish(), observacoes: z.string().nullish() }), body);
    const senha = b.senha ? selar(b.senha) : null;
    if (b.id) {
      await q(`update cofre set servico=$2, url=$3, usuario=$4, observacoes=$5, cliente_id=$6 ${senha ? ', senha_selada=$7' : ''} where id=$1`, [b.id, b.servico, b.url ?? null, b.usuario ?? null, b.observacoes ?? null, b.cliente_id ?? null, ...(senha ? [senha] : [])]);
      return { id: b.id };
    }
    return q1('insert into cofre (cliente_id, servico, url, usuario, senha_selada, observacoes) values ($1,$2,$3,$4,$5,$6) returning id', [b.cliente_id ?? null, b.servico, b.url ?? null, b.usuario ?? null, senha, b.observacoes ?? null]);
  }

  @Get('cofre')
  listarCofre(@Query('cliente_id') clienteId?: string) {
    return q(
      `select k.id, k.cliente_id, k.servico, k.url, k.usuario, k.observacoes, (k.senha_selada is not null) as tem_senha, k.ultimo_acesso_em, c.nome as cliente_nome, c.cor as cliente_cor
       from cofre k left join clientes c on c.id=k.cliente_id ${clienteId ? 'where k.cliente_id=$1' : ''} order by c.nome nulls first, k.servico`,
      clienteId ? [clienteId] : [],
    );
  }

  /** Mostra a senha só depois de confirmar a senha do painel. */
  @Post('cofre/:id/revelar')
  async revelar(@Sess() s: Sessao, @Param('id') id: string, @Body() body: unknown) {
    const { senha } = validar(z.object({ senha: z.string().min(1) }), body);
    if (!(await conferirSenha(s.usuarioId, senha))) throw new BadRequestException('Senha do painel incorreta.');
    const k = existe(await q1('update cofre set ultimo_acesso_em=now() where id=$1 returning senha_selada, cliente_id, servico', [id]));
    await registrar(k.cliente_id, 'cofre', `Acesso revelado: ${k.servico}`);
    return { senha: abrir(k.senha_selada) };
  }

  @Post('cofre/:id/excluir')
  async excluirCofre(@Param('id') id: string) {
    await q('delete from cofre where id=$1', [id]);
    return { ok: true };
  }

  // ------------------------------------------------------------ arquivos
  @Post('arquivos')
  async enviar(@Body() body: unknown) {
    const b = validar(z.object({ nome: z.string().min(1), base64: z.string().min(1), tipo: z.string().optional(), cliente_id: z.string().uuid().nullish(), pedido_id: z.string().uuid().nullish(), chamado_id: z.string().uuid().nullish(), publico: z.boolean().default(false) }), body);
    const g = guardar(b.nome, b.base64);
    const a = await q1('insert into arquivos (cliente_id, pedido_id, chamado_id, nome, caminho, tipo, tamanho, enviado_por, publico) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *', [b.cliente_id ?? null, b.pedido_id ?? null, b.chamado_id ?? null, b.nome, g.caminho, b.tipo ?? null, g.tamanho, 'Wide', b.publico]);
    return { ...a, url: b.publico ? `${urlPublica()}/v1/a/${a.id}/${encodeURIComponent(b.nome)}` : linkArquivo(a.id) };
  }

  @Get('arquivos')
  async listarArquivos(@Query('cliente_id') clienteId?: string, @Query('pedido_id') pedidoId?: string, @Query('chamado_id') chamadoId?: string) {
    const l = await q(
      `select * from arquivos where ($1::uuid is null or cliente_id=$1) and ($2::uuid is null or pedido_id=$2) and ($3::uuid is null or chamado_id=$3) order by criado_em desc limit 200`,
      [clienteId || null, pedidoId || null, chamadoId || null],
    );
    return l.map((a) => ({ ...a, url: linkArquivo(a.id) }));
  }

  /** Arte pública (link fixo, sem login). */
  @Publico()
  @Get('a/:id/:nome')
  async publico(@Param('id') id: string, @Res() res: Response) {
    const a = /^[0-9a-f-]{36}$/.test(id) ? await q1('select * from arquivos where id=$1 and publico', [id]) : null;
    const p = a ? join(PASTA, a.caminho) : '';
    if (!a || !existsSync(p)) return res.status(404).send('Arquivo não encontrado.');
    if (a.tipo) res.type(a.tipo);
    res.setHeader('cache-control', 'public, max-age=86400');
    return res.sendFile(p);
  }

  @Publico()
  @Get('arquivo/:id')
  async baixar(@Param('id') id: string, @Query('e') e: string, @Query('s') s: string, @Res() res: Response) {
    if (!conferirLink(id, e, s)) return res.status(403).send('Link expirado.');
    const a = await q1('select * from arquivos where id=$1', [id]);
    const p = a ? join(PASTA, a.caminho) : '';
    if (!a || !existsSync(p)) return res.status(404).send('Arquivo não encontrado.');
    res.setHeader('content-disposition', `inline; filename="${encodeURIComponent(a.nome)}"`);
    if (a.tipo) res.type(a.tipo);
    return res.sendFile(p);
  }
}
