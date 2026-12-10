import { BadRequestException, Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { q, q1, registrar, transacao } from '../db/conexao';
import { avisarCliente, reais } from '../servicos/clientes';
import { consultarCnpj } from '../servicos/cnpj';
import { urlPortal } from '../servicos/config';
import { avisarWide, enviarEmail, enviarWhatsapp, botaoEmail, esc } from '../servicos/notificar';
import { existe, Publico, so, validar } from './comum';
import { listarVisitas, registrarVisita } from '../servicos/propostas';

@Controller()
export class ComercialController {
  /** Lead fechado vira cliente (com os dados da Receita, se tiver CNPJ). */
  @Post('leads/:id/converter')
  async converter(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ tipo: z.enum(['interno', 'externo']).default('externo'), nome: z.string().optional() }), body ?? {});
    const lead = existe(await q1('select * from leads where id=$1', [id]), 'Lead não encontrado.');
    if (lead.cliente_id) return { cliente_id: lead.cliente_id };
    const cnpj = so(lead.cnpj);
    let receita: Awaited<ReturnType<typeof consultarCnpj>> | null = null;
    if (cnpj.length === 14) receita = await consultarCnpj(cnpj).catch(() => null);
    return transacao(async (c) => {
      const ja = cnpj.length === 14 ? await q1('select id from clientes where cnpj=$1', [cnpj], c) : null;
      const cliente =
        ja ??
        (await q1(
          `insert into clientes (nome, tipo, status, razao_social, cnpj, cnae, situacao, endereco, socios, telefone, email, cliente_desde)
           values ($1,$2,'implantacao',$3,$4,$5,$6,$7,$8,$9,$10,current_date) returning id`,
          [
            b.nome || lead.empresa || receita?.nomeFantasia || receita?.razaoSocial || lead.nome,
            b.tipo,
            receita?.razaoSocial ?? null,
            cnpj.length === 14 ? cnpj : null,
            receita?.cnae ?? null,
            receita?.situacao ?? null,
            JSON.stringify(receita?.endereco ?? {}),
            JSON.stringify(receita?.socios ?? []),
            lead.telefone ?? receita?.telefone ?? null,
            lead.email ?? receita?.email ?? null,
          ],
          c,
        ))!;
      await q('insert into contatos (cliente_id, nome, telefone, email, financeiro, aprova_conteudo, acesso_portal) values ($1,$2,$3,$4,true,true,true)', [cliente.id, lead.nome, lead.telefone, lead.email], c);
      await q(`update leads set etapa='ganho', cliente_id=$2, atualizado_em=now() where id=$1`, [id, cliente.id], c);
      await q('update propostas set cliente_id=$2 where lead_id=$1', [id, cliente.id], c);
      await registrar(cliente.id, 'cliente', `Cliente criado a partir do lead "${lead.empresa || lead.nome}"`, undefined, c);
      return { cliente_id: cliente.id };
    });
  }

  @Post('propostas/:id/enviar')
  async enviarProposta(@Param('id') id: string) {
    const p = existe(await q1('select p.*, l.nome as lead_nome, l.email as lead_email, l.telefone as lead_tel from propostas p left join leads l on l.id=p.lead_id where p.id=$1', [id]));
    const link = `${urlPortal()}/portal/proposta/${p.token}`;
    const texto = `Olá! Segue a proposta da Wide Inteligência Comercial: ${p.titulo}.`;
    let r: { enviados: number; falhas: string[] } = { enviados: 0, falhas: [] };
    if (p.cliente_id) r = await avisarCliente(p.cliente_id, 'todos', `Proposta: ${p.titulo}`, texto, link, 'Ver proposta');
    else {
      if (p.lead_email) {
        const e = await enviarEmail(p.lead_email, `Proposta: ${p.titulo}`, `<p>${esc(texto)}</p>${botaoEmail(link, 'Ver proposta')}`);
        e.ok ? r.enviados++ : r.falhas.push(String(e.erro));
      }
      if (p.lead_tel) {
        const w = await enviarWhatsapp(p.lead_tel, `${texto}\n\n👉 ${link}`);
        w.ok ? r.enviados++ : r.falhas.push(String(w.erro));
      }
    }
    await q(`update propostas set status=case when status='rascunho' then 'enviada' else status end, enviada_em=now() where id=$1`, [id]);
    if (p.lead_id) await q(`update leads set etapa=case when etapa in ('novo','contato','diagnostico') then 'proposta' else etapa end, atualizado_em=now() where id=$1`, [p.lead_id]);
    return { link, ...r };
  }

  /** Proposta aceita → contrato em rascunho com os itens dela. */
  @Post('propostas/:id/contrato')
  async gerarContrato(@Param('id') id: string) {
    const p = existe(await q1('select * from propostas where id=$1', [id]));
    if (!p.cliente_id) throw new BadRequestException('Converta o lead em cliente antes de gerar o contrato.');
    const itens = (p.itens ?? []) as { servico?: string; descricao?: string; valor_centavos?: number; modelo?: string; quantidade?: number }[];
    const mensal = itens.filter((i) => i.modelo === 'mensal').reduce((a, i) => a + (i.valor_centavos ?? 0) * (i.quantidade ?? 1), 0);
    const projeto = itens.filter((i) => i.modelo !== 'mensal').reduce((a, i) => a + (i.valor_centavos ?? 0) * (i.quantidade ?? 1), 0);
    const c = await q1(
      `insert into contratos (cliente_id, proposta_id, titulo, tipo, servicos, valor_mensal_centavos, valor_total_centavos, inicio, dia_vencimento)
       values ($1,$2,$3,$4,$5,$6,$7,current_date,10) returning id`,
      [p.cliente_id, id, p.titulo, mensal && !projeto ? 'mensalidade' : 'projeto', JSON.stringify(itens.map((i) => ({ nome: i.servico || i.descricao, valor_centavos: i.valor_centavos, modelo: i.modelo }))), mensal || null, projeto || null],
    );
    await registrar(p.cliente_id, 'contrato', `Contrato gerado da proposta "${p.titulo}"`, { tipo: 'contratos', id: c.id });
    return c;
  }

  /** Apresentação em HTML da proposta (abre em clientes.wideic.com/portal/p/<token>). */
  @Post('propostas/:id/apresentacao')
  async definirApresentacao(@Param('id') id: string, @Body() body: unknown) {
    const { html } = validar(z.object({ html: z.string().min(20).max(30_000_000) }), body);
    existe(await q1('select id from propostas where id=$1', [id]));
    await q(`insert into proposta_apresentacoes (proposta_id, html) values ($1,$2)
      on conflict (proposta_id) do update set html=excluded.html, atualizado_em=now()`, [id, html]);
    return { ok: true };
  }

  @Post('propostas/:id/apresentacao/remover')
  async removerApresentacao(@Param('id') id: string) {
    await q('delete from proposta_apresentacoes where proposta_id=$1', [id]);
    return { ok: true };
  }

  /** Cada abertura do link pelo cliente: quando, aparelho e tempo na página. */
  @Get('propostas/:id/visitas')
  visitas(@Param('id') id: string) {
    return listarVisitas(id);
  }

  // ---------------------------------------------------------------- página pública da proposta
  @Publico()
  @Get('publico/proposta/:token')
  async verProposta(@Param('token') token: string) {
    const p = existe(await q1(`select p.*, coalesce(c.nome, l.empresa, l.nome) as para from propostas p left join clientes c on c.id=p.cliente_id left join leads l on l.id=p.lead_id where token=$1`, [token]), 'Proposta não encontrada.');
    const itens = (p.itens ?? []) as Record<string, unknown>[];
    return {
      titulo: p.titulo, para: p.para, conteudo: p.conteudo, validade: p.validade, status: p.status, video_url: p.video_url, pdf_url: p.pdf_url,
      mostrar_preco: p.mostrar_preco,
      tem_apresentacao: !!(await q1('select 1 from proposta_apresentacoes where proposta_id=$1', [p.id])),
      itens: itens.map((i) => (p.mostrar_preco ? i : { ...i, valor_centavos: undefined })),
      valor_total_centavos: p.mostrar_preco ? p.valor_total_centavos : null,
    };
  }

  /** Rastreio de abertura chamado pela página da apresentação (robôs de prévia não executam e não contam). */
  @Publico()
  @Post('publico/proposta/:token/visita')
  @HttpCode(200)
  async visita(@Param('token') token: string, @Body() body: unknown, @Req() req: Request) {
    const b = (body ?? {}) as { visita?: string; segundos?: number };
    return (await registrarVisita(token, req.ip, String(req.headers['user-agent'] ?? ''), b)) ?? { visita: null };
  }

  @Publico()
  @Post('publico/proposta/:token/:acao')
  async responder(@Param('token') token: string, @Param('acao') acao: string, @Body() body: unknown) {
    if (!['aceitar', 'recusar'].includes(acao)) throw new BadRequestException('Ação inválida.');
    const { comentario } = validar(z.object({ comentario: z.string().max(2000).optional() }), body ?? {});
    const p = existe(await q1('select * from propostas where token=$1', [token]));
    if (['aceita', 'recusada'].includes(p.status)) return { status: p.status };
    const status = acao === 'aceitar' ? 'aceita' : 'recusada';
    await q('update propostas set status=$2, respondida_em=now() where id=$1', [p.id, status]);
    if (p.lead_id) await q(`update leads set etapa=$2, observacoes=concat_ws(E'\n', observacoes, $3::text), atualizado_em=now() where id=$1`, [p.lead_id, acao === 'aceitar' ? 'negociacao' : 'perdido', comentario ? `Comentário na proposta: ${comentario}` : null]);
    await avisarWide(`Proposta ${status}`, `${p.titulo} (${reais(p.valor_total_centavos)})${comentario ? `\nComentário: ${comentario}` : ''}`);
    return { status };
  }
}
