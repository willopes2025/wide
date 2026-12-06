import { BadRequestException, Body, Controller, Get, Headers, Param, ParseIntPipe, Post, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { q, q1 } from '../db/conexao';
import { guardar, linkArquivo } from '../servicos/arquivos';
import { urlPortal } from '../servicos/config';
import { avisarWide } from '../servicos/notificar';
import { existe, Publico, validar } from './comum';
import { abrirChamado } from './suporte.controller';

/** O sistema do cliente se identifica com a mesma chave da ponte da implantação (HUB_CHAVE, cabeçalho x-hub-chave). */
async function ponte(chave?: string) {
  const k = String(chave ?? '').trim();
  if (k.length < 16) throw new UnauthorizedException('Chave do Hub ausente.');
  const p = await q1('select pp.projeto_id, pr.cliente_id, pr.nome as projeto from projeto_pontes pp join projetos pr on pr.id = pp.projeto_id where pp.chave = $1', [k]);
  if (!p?.cliente_id) throw new UnauthorizedException('Chave do Hub inválida.');
  return p as { projeto_id: string; cliente_id: string; projeto: string };
}

const CATEGORIAS = ['erro', 'duvida', 'melhoria', 'financeiro', 'acesso', 'conteudo', 'outro'] as const;

/**
 * Suporte dentro do sistema do cliente (ex.: tela "Fale com a Wide" da Aritana): os chamados nascem e vivem aqui no Hub,
 * e o sistema do cliente só mostra e responde por esta ponte.
 */
@Controller('ponte/suporte')
export class PonteSuporteController {
  @Publico()
  @Get('chamados')
  async listar(@Headers('x-hub-chave') chave?: string) {
    const p = await ponte(chave);
    return q(
      `select c.numero, c.titulo, c.categoria, c.prioridade, c.status, c.solicitante, c.contato, c.criado_em, c.atualizado_em, c.token,
        (select count(*)::int from chamado_mensagens m where m.chamado_id = c.id and not m.interna) as mensagens,
        (select m.autor from chamado_mensagens m where m.chamado_id = c.id and not m.interna order by m.em desc limit 1) as ultimo_autor
       from chamados c where c.cliente_id = $1 order by c.atualizado_em desc limit 200`,
      [p.cliente_id],
    );
  }

  @Publico()
  @Post('chamados')
  async abrir(@Headers('x-hub-chave') chave: string | undefined, @Body() body: unknown) {
    const p = await ponte(chave);
    const b = validar(
      z.object({
        titulo: z.string().trim().min(3).max(150),
        descricao: z.string().trim().min(5).max(8000),
        categoria: z.enum(CATEGORIAS).default('duvida'),
        prioridade: z.enum(['baixa', 'media', 'alta', 'urgente']).default('media'),
        solicitante: z.string().max(120).nullish(),
        contato: z.string().max(160).nullish(),
        tela: z.string().max(300).nullish(),
        anexos: z.array(z.object({ nome: z.string().min(1).max(160), base64: z.string().min(1), tipo: z.string().max(80).nullish() })).max(5).default([]),
      }),
      body,
    );
    const descricao = `${b.descricao}${b.tela ? `\n\nTela: ${b.tela}` : ''}\n\n(aberto pelo ${p.projeto})`;
    const ch = await abrirChamado({ cliente_id: p.cliente_id, projeto_id: p.projeto_id, titulo: b.titulo, descricao, solicitante: b.solicitante, contato: b.contato, origem: 'api', categoria: b.categoria, prioridade: b.prioridade });
    for (const a of b.anexos) {
      const g = guardar(a.nome, a.base64);
      await q('insert into arquivos (cliente_id, chamado_id, nome, caminho, tipo, tamanho, enviado_por) values ($1,$2,$3,$4,$5,$6,$7)', [p.cliente_id, ch.id, a.nome, g.caminho, a.tipo ?? null, g.tamanho, b.solicitante ?? null]);
    }
    return { numero: ch.numero, token: ch.token, acompanhar: `${urlPortal()}/portal/chamado/${ch.token}` };
  }

  @Publico()
  @Get('chamados/:numero')
  async ver(@Headers('x-hub-chave') chave: string | undefined, @Param('numero', ParseIntPipe) numero: number) {
    const p = await ponte(chave);
    const ch = existe(await q1('select id, numero, titulo, categoria, prioridade, status, solicitante, criado_em, atualizado_em, token from chamados where numero = $1 and cliente_id = $2', [numero, p.cliente_id]), 'Chamado não encontrado.');
    const [mensagens, arquivos] = await Promise.all([
      q('select autor, nome, texto, em from chamado_mensagens where chamado_id = $1 and not interna order by em', [ch.id]),
      q('select id, nome, criado_em from arquivos where chamado_id = $1 order by criado_em', [ch.id]),
    ]);
    const base = (process.env.PUBLIC_URL ?? 'https://hub.wideic.com').replace(/\/$/, '');
    return { ...ch, id: undefined, mensagens, arquivos: arquivos.map((a) => ({ nome: a.nome, url: `${base}${linkArquivo(a.id)}`, em: a.criado_em })) };
  }

  @Publico()
  @Post('chamados/:numero/responder')
  async responder(@Headers('x-hub-chave') chave: string | undefined, @Param('numero', ParseIntPipe) numero: number, @Body() body: unknown) {
    const p = await ponte(chave);
    const b = validar(z.object({ texto: z.string().trim().min(1).max(8000), nome: z.string().max(120).nullish(), anexos: z.array(z.object({ nome: z.string().min(1).max(160), base64: z.string().min(1), tipo: z.string().max(80).nullish() })).max(5).default([]) }), body);
    const ch = existe(await q1('select * from chamados where numero = $1 and cliente_id = $2', [numero, p.cliente_id]), 'Chamado não encontrado.');
    if (ch.status === 'fechado') throw new BadRequestException('Este chamado foi fechado. Abra um novo, por favor.');
    await q('insert into chamado_mensagens (chamado_id, autor, nome, texto) values ($1,$2,$3,$4)', [ch.id, 'cliente', b.nome ?? ch.solicitante, b.texto]);
    for (const a of b.anexos) {
      const g = guardar(a.nome, a.base64);
      await q('insert into arquivos (cliente_id, chamado_id, nome, caminho, tipo, tamanho, enviado_por) values ($1,$2,$3,$4,$5,$6,$7)', [p.cliente_id, ch.id, a.nome, g.caminho, a.tipo ?? null, g.tamanho, b.nome ?? null]);
    }
    await q(`update chamados set status = case when status in ('aguardando_cliente','resolvido') then 'andamento' else status end, atualizado_em = now() where id = $1`, [ch.id]);
    await avisarWide(`Resposta no chamado #${ch.numero} (${p.projeto})`, b.texto.slice(0, 300));
    return { ok: true };
  }

  /** Corrigir o chamado: assunto, tipo, prioridade e, enquanto a Wide não respondeu, o texto do pedido. */
  @Publico()
  @Post('chamados/:numero/editar')
  async editar(@Headers('x-hub-chave') chave: string | undefined, @Param('numero', ParseIntPipe) numero: number, @Body() body: unknown) {
    const p = await ponte(chave);
    const b = validar(z.object({ titulo: z.string().trim().min(3).max(150).optional(), descricao: z.string().trim().min(5).max(8000).optional(), categoria: z.enum(CATEGORIAS).optional(), prioridade: z.enum(['baixa', 'media', 'alta', 'urgente']).optional(), nome: z.string().max(120).nullish() }), body);
    const ch = existe(await q1('select * from chamados where numero = $1 and cliente_id = $2', [numero, p.cliente_id]), 'Chamado não encontrado.');
    if (['resolvido', 'fechado'].includes(ch.status)) throw new BadRequestException('Chamado já encerrado: abra um novo, por favor.');
    if (b.descricao) {
      const respondeu = await q1(`select 1 from chamado_mensagens where chamado_id = $1 and autor = 'wide' and not interna limit 1`, [ch.id]);
      if (respondeu) throw new BadRequestException('A Wide já respondeu: para completar o pedido, mande uma mensagem no chamado.');
      const primeira = await q1('select id from chamado_mensagens where chamado_id = $1 order by em limit 1', [ch.id]);
      if (primeira) await q('update chamado_mensagens set texto = $2 where id = $1', [primeira.id, b.descricao]);
    }
    await q(
      `update chamados set titulo = coalesce($2, titulo), descricao = coalesce($3, descricao), categoria = coalesce($4, categoria), prioridade = coalesce($5, prioridade), atualizado_em = now() where id = $1`,
      [ch.id, b.titulo ?? null, b.descricao ?? null, b.categoria ?? null, b.prioridade ?? null],
    );
    await q('insert into chamado_mensagens (chamado_id, autor, nome, texto, interna) values ($1,$2,$3,$4,true)', [ch.id, 'cliente', b.nome ?? null, `✏️ Chamado editado por ${b.nome ?? 'cliente'} (${[b.titulo && 'assunto', b.descricao && 'texto', b.categoria && 'tipo', b.prioridade && 'prioridade'].filter(Boolean).join(', ')}).`]);
    return { ok: true };
  }

  /** O cliente desiste do chamado (resolveu sozinho, abriu por engano): fica fechado, com o motivo. */
  @Publico()
  @Post('chamados/:numero/cancelar')
  async cancelar(@Headers('x-hub-chave') chave: string | undefined, @Param('numero', ParseIntPipe) numero: number, @Body() body: unknown) {
    const p = await ponte(chave);
    const b = validar(z.object({ motivo: z.string().trim().max(500).nullish(), nome: z.string().max(120).nullish() }), body);
    const ch = existe(await q1('select * from chamados where numero = $1 and cliente_id = $2', [numero, p.cliente_id]), 'Chamado não encontrado.');
    if (ch.status === 'fechado') return { ok: true };
    await q('insert into chamado_mensagens (chamado_id, autor, nome, texto) values ($1,$2,$3,$4)', [ch.id, 'cliente', b.nome ?? ch.solicitante, `Chamado cancelado pelo cliente.${b.motivo ? ` Motivo: ${b.motivo}` : ''}`]);
    await q(`update chamados set status = 'fechado', resolvido_em = coalesce(resolvido_em, now()), atualizado_em = now() where id = $1`, [ch.id]);
    await avisarWide(`Chamado #${ch.numero} cancelado (${p.projeto})`, b.motivo ?? ch.titulo);
    return { ok: true };
  }
}
