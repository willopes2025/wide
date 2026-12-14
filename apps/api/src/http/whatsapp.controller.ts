import { BadRequestException, Body, Controller, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { existsSync } from 'node:fs';
import { z } from 'zod';
import { q, q1, registrar } from '../db/conexao';
import { desconectar } from '../servicos/wa/evolution';
import { caminhoMidia, linkMidia, linkValido, LIMITE_MIDIA, tipoPorMime } from '../servicos/wa/midia';
import { conectar, conexao, enviar, estadoNumero, garantirConversa, fonte, ligarWebhookExterno, lerWebhook, numero, receber, so } from '../servicos/wa/whatsapp';
import { abrirChamado } from './suporte.controller';
import { analisarConversa } from '../servicos/triagem';
import { recuperar, ultimo } from '../servicos/wa/vigia';
import { existe, Publico, Sess, Sessao, validar } from './comum';

const erro = (e: unknown) => {
  throw new BadRequestException((e as Error).message);
};

@Controller('wa')
export class WhatsappController {
  @Get('numero')
  estado() {
    return estadoNumero();
  }

  @Post('numero/conectar')
  conectar() {
    return conectar().catch(erro);
  }

  /** Busca no servidor do WhatsApp as mensagens das últimas horas que não chegaram (queda, atualização do Hub). */
  @Post('numero/recuperar')
  async recuperarMsgs(@Body() body: { horas?: number }) {
    const horas = Math.min(Math.max(Number(body?.horas) || 24, 1), 24 * 7);
    const recuperadas = await recuperar(new Date(Date.now() - horas * 3600_000)).catch(erro);
    return { recuperadas, ...ultimo };
  }

  @Get('numero/quedas')
  quedas() {
    return q('select caiu_em, estado, voltou_em, recuperadas from wa_quedas order by id desc limit 30');
  }

  /** Grupos do WhatsApp no chat: lê ou liga/desliga na instância (o resto da configuração fica igual). */
  @Get('numero/grupos')
  async gruposEstado() {
    const cx = await conexao();
    if (!cx.grupos) return { suportado: false, ligado: false };
    return { suportado: true, ligado: await cx.grupos().catch(() => false) };
  }

  @Post('numero/grupos')
  async gruposLigar(@Body() body: { ligar?: boolean }) {
    const cx = await conexao();
    if (!cx.grupos) throw new BadRequestException('Grupos só funcionam com a conexão por QR code (Evolution).');
    return { suportado: true, ligado: await cx.grupos(body?.ligar !== false).catch(erro) };
  }

  @Post('numero/receber-no-hub')
  receberNoHub() {
    return ligarWebhookExterno().catch(erro);
  }

  @Post('numero/desconectar')
  async sair() {
    if ((await fonte()).externo) throw new BadRequestException('Este número é o de Configurações › WhatsApp; desconecte por lá.');
    const n = await numero();
    await desconectar(n.id);
    await q(`update wa_numero set estado='close' where id=$1`, [n.id]);
    return { ok: true };
  }

  @Publico()
  @Post('webhook/:segredo')
  async webhook(@Param('segredo') segredo: string, @Body() body: unknown) {
    const n = await q1('select id from wa_numero where segredo=$1', [segredo]);
    if (!n) throw new BadRequestException('webhook desconhecido');
    await receber(await lerWebhook(body));
    return { ok: true };
  }

  @Get('conversas')
  conversas(@Query('filtro') filtro?: string, @Query('busca') busca?: string) {
    const onde = ['not c.arquivada'];
    if (filtro === 'nao_lidas') onde.push('c.nao_lidas > 0');
    if (filtro === 'leads') onde.push('c.lead_id is not null and c.cliente_id is null');
    if (filtro === 'clientes') onde.push('c.cliente_id is not null');
    if (filtro === 'arquivadas') onde[0] = 'c.arquivada';
    const params: unknown[] = [];
    if (busca) {
      params.push(`%${busca}%`);
      onde.push(`(c.nome ilike $1 or c.telefone like $1 or l.empresa ilike $1 or cl.nome ilike $1)`);
    }
    return q(
      `select c.*, l.nome as lead_nome, l.empresa as lead_empresa, l.etapa as lead_etapa, cl.nome as cliente_nome, cl.cor as cliente_cor
       from wa_conversas c left join leads l on l.id=c.lead_id left join clientes cl on cl.id=c.cliente_id
       where ${onde.join(' and ')} order by c.fixada desc, c.ultima_em desc nulls last limit 300`,
      params,
    );
  }

  @Get('conversas/:id')
  async conversa(@Param('id') id: string) {
    const c = existe(await q1(
      `select c.*, l.nome as lead_nome, l.empresa as lead_empresa, l.etapa as lead_etapa, l.valor_estimado_centavos, l.proxima_acao, l.proxima_acao_em, l.interesse, l.origem,
         cl.nome as cliente_nome, cl.cor as cliente_cor, ct.nome as contato_nome
       from wa_conversas c left join leads l on l.id=c.lead_id left join clientes cl on cl.id=c.cliente_id left join contatos ct on ct.id=c.contato_id where c.id=$1`, [id]), 'Conversa não encontrada.');
    const msgs = await q('select * from wa_mensagens where conversa_id=$1 order by quando desc limit 300', [id]);
    const chamados = await q(`select id, numero, titulo, status, prioridade, criado_pela_ia from chamados where status in ('aberto','andamento','aguardando_cliente')
      and (wa_conversa_id=$1 or ($2::uuid is not null and cliente_id=$2)) order by criado_em desc`, [c.id, c.cliente_id]);
    await q('update wa_conversas set nao_lidas=0 where id=$1', [id]);
    return { ...c, chamados, mensagens: msgs.reverse().map((m) => ({ ...m, url: linkMidia(m.midia_caminho) })) };
  }

  @Post('conversas/:id/enviar')
  async enviarMsg(@Sess() s: Sessao, @Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ texto: z.string().max(4000).optional(), arquivo: z.object({ nome: z.string(), base64: z.string(), tipo: z.string() }).optional(), citar: z.object({ idExterno: z.string(), minha: z.boolean(), texto: z.string().nullable() }).optional() }), body);
    if (!b.texto?.trim() && !b.arquivo) throw new BadRequestException('Escreva a mensagem ou anexe um arquivo.');
    let midia;
    if (b.arquivo) {
      const conteudo = Buffer.from(b.arquivo.base64.replace(/^data:[^;]+;base64,/, ''), 'base64');
      if (conteudo.length > LIMITE_MIDIA) throw new BadRequestException('Arquivo maior que 25 MB.');
      midia = { conteudo, mime: b.arquivo.tipo || 'application/octet-stream', nome: b.arquivo.nome };
    }
    const tipo = midia ? tipoPorMime(midia.mime) : 'texto';
    return enviar(id, { tipo, texto: b.texto, midia, citar: b.citar }, s.nome).catch(erro);
  }

  @Post('nova')
  async nova(@Sess() s: Sessao, @Body() body: unknown) {
    const b = validar(z.object({ telefone: z.string().min(10), texto: z.string().min(1), nome: z.string().optional() }), body);
    let tel = so(b.telefone);
    if (tel.length <= 11) tel = '55' + tel;
    const c = await garantirConversa(tel, b.nome ?? null, true);
    await enviar(c.id, { tipo: 'texto', texto: b.texto }, s.nome).catch(erro);
    return { id: c.id };
  }

  @Post('conversas/:id/ligar')
  async ligar(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ lead_id: z.string().uuid().nullish(), cliente_id: z.string().uuid().nullish() }), body);
    if (b.lead_id !== undefined) await q('update wa_conversas set lead_id=$2 where id=$1', [id, b.lead_id]);
    if (b.cliente_id !== undefined) await q('update wa_conversas set cliente_id=$2 where id=$1', [id, b.cliente_id]);
    return { ok: true };
  }

  @Post('conversas/:id/lead')
  async criarLead(@Param('id') id: string) {
    const c = existe(await q1('select * from wa_conversas where id=$1', [id]));
    if (c.lead_id) return { lead_id: c.lead_id };
    const l = await q1(`insert into leads (nome, telefone, origem, etapa) values ($1,$2,'whatsapp','novo') returning id`, [c.nome || `+${c.telefone}`, c.telefone]);
    await q('update wa_conversas set lead_id=$2 where id=$1', [id, l.id]);
    return { lead_id: l.id };
  }

  /** Liga/desliga a leitura da IA nesta conversa (ex.: conversa pessoal). */
  @Post('conversas/:id/ia')
  async ia(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ ignorar: z.boolean() }), body);
    await q('update wa_conversas set ia_ignorar=$2, ia_pessoal=false where id=$1', [id, b.ignorar]);
    return { ok: true };
  }

  /** Pede para a IA ler a conversa agora. */
  @Post('conversas/:id/triar')
  async triar(@Param('id') id: string) {
    await q('update wa_conversas set ia_pessoal=false where id=$1', [id]);
    await analisarConversa(id);
    return { ok: true };
  }

  @Post('conversas/:id/chamado')
  async chamado(@Param('id') id: string, @Body() body: unknown) {
    const { texto } = validar(z.object({ texto: z.string().optional() }), body ?? {});
    const c = existe(await q1('select * from wa_conversas where id=$1', [id]));
    const ultimas = await q(`select texto from wa_mensagens where conversa_id=$1 and not minha and texto is not null order by quando desc limit 5`, [id]);
    const descricao = texto?.trim() || ultimas.reverse().map((m) => m.texto).join('\n') || 'Pedido recebido pelo WhatsApp';
    const ch = await abrirChamado({ cliente_id: c.cliente_id, descricao, solicitante: c.nome, contato: `+${c.telefone}`, origem: 'whatsapp' });
    if (c.cliente_id) await registrar(c.cliente_id, 'suporte', `Chamado #${ch.numero} aberto pelo WhatsApp`);
    return ch;
  }

  @Post('conversas/:id/arquivar')
  async arquivar(@Param('id') id: string, @Body() body: { arquivada?: boolean; fixada?: boolean }) {
    if (body?.arquivada !== undefined) await q('update wa_conversas set arquivada=$2 where id=$1', [id, !!body.arquivada]);
    if (body?.fixada !== undefined) await q('update wa_conversas set fixada=$2 where id=$1', [id, !!body.fixada]);
    return { ok: true };
  }

  @Publico()
  @Get('midia/*caminho')
  midia(@Req() req: { path: string }, @Query('e') e: string, @Query('a') a: string, @Res() res: Response) {
    const rel = decodeURIComponent(req.path.replace(/^.*?\/wa\/midia\//, ''));
    if (!linkValido(rel, e, a)) return res.status(403).send('Link expirado.');
    const p = caminhoMidia(rel);
    if (!p || !existsSync(p)) return res.status(404).send('Mídia não encontrada.');
    return res.sendFile(p);
  }
}
