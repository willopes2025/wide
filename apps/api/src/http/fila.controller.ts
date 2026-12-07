import { BadRequestException, Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { q, q1 } from '../db/conexao';
import { gravarClassificacao, montarFila, priorizar } from '../servicos/fila';
import { marcarPasso } from '../servicos/implantacao';
import { validar } from './comum';

/** Fila única das pendências de implantação de todas as lojas, por urgência. */
@Controller('fila')
export class FilaController {
  @Get()
  ler() {
    return montarFila();
  }

  /** Refaz a classificação automática (o que você escolheu à mão fica). */
  @Post('reclassificar')
  reclassificar() {
    return montarFila(true);
  }

  /** Classificação em lote feita pelo Claude (não mexe no que foi escolhido à mão). */
  @Post('classificar')
  classificar(@Body() body: unknown) {
    const b = validar(z.object({ itens: z.array(z.object({ projeto_id: z.string().uuid(), chave: z.string(), prioridade: z.enum(['urgente', 'importante', 'circunstancial']), motivo: z.string().max(200).nullish() })).max(500) }), body);
    return gravarClassificacao(b.itens);
  }

  @Patch(':projeto/:chave')
  async mudar(@Param('projeto') projeto: string, @Param('chave') chave: string, @Body() body: unknown) {
    const b = validar(z.object({ prioridade: z.enum(['urgente', 'importante', 'circunstancial']).optional(), adiar_dias: z.number().int().min(0).max(365).nullable().optional() }), body);
    await priorizar(projeto, chave, b);
    return { ok: true };
  }

  /** Muda a situação do passo: no sistema do cliente (sis:) ou na entrega do Hub (hub:). */
  @Post(':projeto/:chave/situacao')
  async situacao(@Param('projeto') projeto: string, @Param('chave') chave: string, @Body() body: unknown) {
    const b = validar(z.object({ valor: z.string(), nota: z.string().nullish() }), body);
    try {
      if (chave.startsWith('sis:')) {
        await marcarPasso(projeto, chave.slice(4), b.valor, b.nota, 'Wil');
      } else if (chave.startsWith('hub:')) {
        const id = chave.slice(4);
        const p = await q1('select modulos from projetos where id=$1', [projeto]);
        if (!p) throw new Error('Projeto não encontrado.');
        const lista = (p.modulos ?? []).map((m: { id: string; status: string; pronto_em?: string | null }) =>
          m.id === id ? { ...m, status: b.valor, pronto_em: b.valor === 'pronto' ? new Date().toISOString().slice(0, 10) : null } : m);
        await q('update projetos set modulos=$2 where id=$1', [projeto, JSON.stringify(lista)]);
      } else throw new Error('Passo desconhecido.');
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    return { ok: true };
  }
}
