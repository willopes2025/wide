import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { q } from '../db/conexao';
import { ConfigAsaas, lerConfig } from '../servicos/config';
import { cancelar, enviarAoAsaas, faturarHoras, gerarRecorrencias, marcarPaga, nfse, sincronizarAsaas, webhookAsaas } from '../servicos/financeiro';
import { dataISO, hoje, Publico, validar } from './comum';

const erro = (e: unknown) => {
  throw new BadRequestException((e as Error).message);
};

@Controller()
export class FinanceiroController {
  @Post('cobrancas/:id/asaas')
  asaas(@Param('id') id: string) {
    return enviarAoAsaas(id).catch(erro);
  }
  @Post('cobrancas/:id/cancelar')
  async cancelar(@Param('id') id: string) {
    await cancelar(id).catch(erro);
    return { ok: true };
  }
  @Post('cobrancas/:id/baixa')
  async baixa(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ data: dataISO.optional(), valor_centavos: z.number().int().positive().optional(), forma: z.string().optional() }), body ?? {});
    await marcarPaga(id, b.valor_centavos ?? null, b.data ?? hoje(), b.forma ?? 'manual');
    return { ok: true };
  }
  @Post('cobrancas/:id/nfse')
  async nota(@Param('id') id: string) {
    await nfse(id).catch(erro);
    return { ok: true };
  }
  @Post('financeiro/gerar-recorrencias')
  gerar() {
    return gerarRecorrencias();
  }
  @Post('financeiro/sincronizar')
  async sincronizar() {
    await sincronizarAsaas();
    return { ok: true };
  }
  @Post('horas/faturar')
  faturar(@Body() body: unknown) {
    const b = validar(z.object({ cliente_id: z.string().uuid(), vencimento: dataISO }), body);
    return faturarHoras(b.cliente_id, b.vencimento).catch(erro);
  }

  /** Receita x custo por cliente no mês (margem real). */
  @Get('financeiro/resumo')
  async resumo(@Query('mes') mes?: string) {
    const m = /^\d{4}-\d{2}$/.test(mes ?? '') ? mes! : hoje().slice(0, 7);
    const porCliente = await q(
      `select c.id, c.nome, c.cor, c.tipo,
        coalesce((select sum(valor_centavos) from recorrencias r where r.cliente_id=c.id and r.ativa),0) as mensal,
        coalesce((select sum(valor_mensal_centavos) from saas_assinaturas s where s.cliente_id=c.id and s.status='ativa'),0) as saas,
        coalesce((select sum(valor_centavos) from cobrancas b where b.cliente_id=c.id and to_char(b.vencimento,'YYYY-MM')=$1 and b.status<>'cancelada'),0) as faturado,
        coalesce((select sum(coalesce(valor_pago_centavos,valor_centavos)) from cobrancas b where b.cliente_id=c.id and b.status='paga' and to_char(b.pago_em,'YYYY-MM')=$1),0) as recebido,
        coalesce((select sum(valor_centavos) from cobrancas b where b.cliente_id=c.id and b.status='atrasada'),0) as atrasado,
        coalesce((select sum(valor_centavos) from custos k where k.cliente_id=c.id and k.quem_paga='wide' and (k.recorrente or k.competencia=$1 or to_char(k.data,'YYYY-MM')=$1)),0) as custo,
        coalesce((select sum(minutos) from horas h where h.cliente_id=c.id and to_char(h.data,'YYYY-MM')=$1),0) as minutos
       from clientes c where c.status<>'encerrado' order by c.tipo desc, c.nome`,
      [m],
    );
    const gerais = await q(`select * from custos where cliente_id is null and quem_paga='wide' and (recorrente or competencia=$1 or to_char(data,'YYYY-MM')=$1) order by valor_centavos desc`, [m]);
    return { mes: m, porCliente, custosGerais: gerais };
  }

  /** Webhook do Asaas. Configure no Asaas: https://hub.wideic.com/v1/webhooks/asaas?token=<token> */
  @Publico()
  @Post('webhooks/asaas')
  async webhook(@Query('token') token: string, @Body() body: Parameters<typeof webhookAsaas>[0]) {
    const c = await lerConfig<ConfigAsaas>('asaas');
    if (!c.webhookToken || token !== c.webhookToken) throw new BadRequestException('Token inválido.');
    return webhookAsaas(body);
  }
}
