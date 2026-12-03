import { Controller, Get, Param, Query } from '@nestjs/common';
import { q, q1 } from '../db/conexao';
import { existe, hoje } from './comum';

@Controller()
export class PainelController {
  @Get('painel')
  async painel() {
    const mes = hoje().slice(0, 7);
    const [fin, mrr, saas, custo, funil, contratos, aprov, chamados, projetos, planos, tarefas, posts, materiais, receitaMeses] = await Promise.all([
      q1(`select
          coalesce(sum(valor_centavos) filter (where status in ('pendente','enviada') and to_char(vencimento,'YYYY-MM')=$1),0) as a_receber_mes,
          coalesce(sum(valor_centavos) filter (where status='atrasada'),0) as atrasado,
          count(*) filter (where status='atrasada') as atrasadas,
          coalesce(sum(coalesce(valor_pago_centavos,valor_centavos)) filter (where status='paga' and to_char(pago_em,'YYYY-MM')=$1),0) as recebido_mes,
          count(*) filter (where status='paga' and nfse_status is null and pago_em >= current_date - 60) as sem_nota
        from cobrancas`, [mes]),
      q1(`select coalesce(sum(valor_centavos),0) as total, count(*) as n from recorrencias where ativa`),
      q(`select produto, count(*) filter (where status='ativa') as ativas, coalesce(sum(valor_mensal_centavos) filter (where status='ativa'),0) as mrr from saas_assinaturas group by produto`),
      q1(`select coalesce(sum(valor_centavos),0) as total from custos where quem_paga='wide' and (recorrente or competencia=$1 or to_char(data,'YYYY-MM')=$1)`, [mes]),
      q(`select etapa, count(*) as n, coalesce(sum(valor_estimado_centavos),0) as valor from leads group by etapa`),
      q(`select c.id, c.numero, c.titulo, c.fim, c.apos_fim, cl.nome as cliente_nome, cl.cor as cliente_cor from contratos c join clientes cl on cl.id=c.cliente_id where c.status='ativo' and c.fim is not null and c.fim <= current_date + 60 order by c.fim`),
      q(`select p.id, p.titulo, p.data, p.status, p.enviado_aprovacao_em, cl.nome as cliente_nome, cl.cor as cliente_cor from conteudo_posts p join clientes cl on cl.id=p.cliente_id where p.status in ('aprovacao','ajuste') order by p.data`),
      q(`select h.id, h.numero, h.titulo, h.prioridade, h.status, h.prazo_resposta, h.primeira_resposta_em, cl.nome as cliente_nome, cl.cor as cliente_cor,
           (h.primeira_resposta_em is null and h.prazo_resposta < now()) as estourado
         from chamados h left join clientes cl on cl.id=h.cliente_id where h.status in ('aberto','andamento','aguardando_cliente')
         order by case h.prioridade when 'urgente' then 0 when 'alta' then 1 when 'media' then 2 else 3 end, h.criado_em`),
      q(`select p.id, p.nome, p.status, p.prazo, cl.nome as cliente_nome, cl.cor as cliente_cor,
           (select count(*) from projeto_etapas e where e.projeto_id=p.id) as total, (select count(*) from projeto_etapas e where e.projeto_id=p.id and e.status='concluida') as feitas,
           (p.prazo < current_date) as atrasado, p.monitor, p.github,
           (select count(*) from jsonb_array_elements(p.modulos) m) as modulos_total, (select count(*) from jsonb_array_elements(p.modulos) m where m->>'status'='pronto') as modulos_prontos
         from projetos p join clientes cl on cl.id=p.cliente_id where p.status in ('planejamento','andamento','homologacao','treinamento') order by p.prazo nulls last`),
      q(`select pl.id, pl.mes, pl.status, pl.enviar_ate, cl.nome as cliente_nome, cl.cor as cliente_cor from conteudo_planos pl join clientes cl on cl.id=pl.cliente_id
         where pl.status in ('rascunho','ajustes') order by pl.enviar_ate`),
      q(`select t.*, cl.nome as cliente_nome, cl.cor as cliente_cor from tarefas t left join clientes cl on cl.id=t.cliente_id where t.status='aberta' order by t.prazo nulls last, t.criado_em limit 30`),
      q(`select p.id, p.titulo, p.data, p.hora, p.status, p.formato, cl.nome as cliente_nome, cl.cor as cliente_cor from conteudo_posts p join clientes cl on cl.id=p.cliente_id
         where p.data between current_date and current_date + 6 and p.status<>'cancelado' order by p.data, p.hora nulls last`),
      q(`select m.id, m.descricao, m.prazo, cl.nome as cliente_nome, cl.cor as cliente_cor from pedidos_material m join clientes cl on cl.id=m.cliente_id where m.status='pendente' order by m.prazo nulls last`),
      q(`select to_char(pago_em,'YYYY-MM') as mes, sum(coalesce(valor_pago_centavos,valor_centavos)) as recebido from cobrancas where status='paga' and pago_em >= date_trunc('month', current_date) - interval '5 months' group by 1 order by 1`),
    ]);
    const mrrSaas = saas.reduce((a, s) => a + Number(s.mrr), 0);
    return {
      mes,
      financeiro: { ...fin, mrr_contratos: mrr?.total ?? 0, recorrencias: mrr?.n ?? 0, mrr_saas: mrrSaas, mrr_total: Number(mrr?.total ?? 0) + mrrSaas, custo_mes: custo?.total ?? 0 },
      saas,
      funil,
      contratosVencendo: contratos,
      aprovacoes: aprov,
      chamados,
      projetos,
      planosPendentes: planos,
      tarefas,
      postsSemana: posts,
      materiais,
      receitaMeses,
    };
  }

  /** Relatório mensal do cliente (a tela imprime em PDF). */
  @Get('relatorio/:clienteId')
  async relatorio(@Param('clienteId') clienteId: string, @Query('mes') mes?: string) {
    const m = /^\d{4}-\d{2}$/.test(mes ?? '') ? mes! : hoje().slice(0, 7);
    const cliente = existe(await q1('select id, nome, cor, marca, instagram from clientes where id=$1', [clienteId]));
    const [posts, campanhas, chamados, horas, cobrancas, projetos, atividades] = await Promise.all([
      q(`select titulo, data, formato, status, tema from conteudo_posts where cliente_id=$1 and to_char(data,'YYYY-MM')=$2 order by data`, [clienteId, m]),
      q(`select * from campanhas where cliente_id=$1 and (to_char(inicio,'YYYY-MM')<=$2) and (fim is null or to_char(fim,'YYYY-MM')>=$2)`, [clienteId, m]),
      q(`select numero, titulo, status, prioridade, criado_em, resolvido_em from chamados where cliente_id=$1 and to_char(criado_em,'YYYY-MM')=$2 order by criado_em`, [clienteId, m]),
      q1(`select coalesce(sum(minutos),0) as minutos from horas where cliente_id=$1 and to_char(data,'YYYY-MM')=$2`, [clienteId, m]),
      q(`select descricao, valor_centavos, vencimento, status from cobrancas where cliente_id=$1 and to_char(vencimento,'YYYY-MM')=$2`, [clienteId, m]),
      q(`select nome, status, prazo, entregue_em, (select count(*) from projeto_etapas e where e.projeto_id=p.id) as total, (select count(*) from projeto_etapas e where e.projeto_id=p.id and e.status='concluida') as feitas from projetos p where cliente_id=$1 and status<>'cancelado'`, [clienteId]),
      q(`select tipo, texto, em from atividades where cliente_id=$1 and to_char(em at time zone 'America/Sao_Paulo','YYYY-MM')=$2 order by em`, [clienteId, m]),
    ]);
    return { mes: m, cliente, posts, campanhas, chamados, horas: horas?.minutos ?? 0, cobrancas, projetos, atividades };
  }

  /** Busca rápida em tudo (barra do topo). */
  @Get('busca')
  async busca(@Query('q') termo: string) {
    if (!termo || termo.trim().length < 2) return [];
    const t = `%${termo.trim()}%`;
    return q(
      `(select 'cliente' as tipo, id, nome as titulo, null as sub from clientes where nome ilike $1 or razao_social ilike $1 or cnpj ilike $1 limit 6)
       union all (select 'lead', id, coalesce(empresa, nome), etapa from leads where nome ilike $1 or empresa ilike $1 limit 5)
       union all (select 'projeto', id, nome, subdominio from projetos where nome ilike $1 or subdominio ilike $1 or repositorio ilike $1 limit 5)
       union all (select 'chamado', id, '#'||numero||' '||titulo, status from chamados where titulo ilike $1 limit 5)
       union all (select 'contrato', id, '#'||numero||' '||titulo, status from contratos where titulo ilike $1 limit 5)`,
      [t],
    );
  }
}
