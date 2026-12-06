import { q } from '../db/conexao';
import { avisarWide } from './notificar';
import { atualizarAtrasadas, gerarRecorrencias, sincronizarAsaas } from './financeiro';
import { nomeMes } from './clientes';
import { conferirTodos } from './monitor';
import { lerTodas } from './implantacao';
import { sincronizarTodos as chamadosDosSistemas } from './chamados-sistemas';
import { atualizarDesempenho, sincronizarPublicados, socialDisponivel } from './social';
import { q1 } from '../db/conexao';

/** Cria a tarefa só uma vez (chave_origem única). */
async function tarefa(chave: string, titulo: string, clienteId: string | null, prazo: string | null, prioridade = 'media', projetoId: string | null = null) {
  await q(
    `insert into tarefas (cliente_id, projeto_id, titulo, prazo, prioridade, origem, chave_origem) values ($1,$2,$3,$4,$5,'automatica',$6) on conflict (chave_origem) do nothing`,
    [clienteId, projetoId, titulo, prazo, prioridade, chave],
  );
}

const proximoMes = () => {
  const d = new Date(Date.now() - 3 * 3600_000);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 7);
};

/** Rotinas automáticas (a cada 15 minutos; as pesadas, uma vez por hora). */
export async function rodar(completo: boolean) {
  await atualizarAtrasadas();
  await conferirTodos().catch((e) => console.error('monitor', e));
  await lerTodas().catch((e) => console.error('implantacao', e));
  await chamadosDosSistemas().catch((e) => console.error('chamados dos sistemas', e));
  await sincronizarPublicados().catch((e) => console.error('social', e));
  if (!completo) return;
  // Métricas das redes: uma vez por dia (a partir das 7h de Brasília).
  const horaSP = new Date(Date.now() - 3 * 3600_000).getUTCHours();
  if (socialDisponivel() && horaSP >= 7) {
    // Roda se ainda não leu hoje, ou se alguma conta falhou (tenta de novo a cada hora).
    const st = await q1(`select count(*)::int as n, count(*) filter (where erro is not null)::int as erros from social_metricas where data=(now() at time zone 'America/Sao_Paulo')::date`);
    if (!st?.n || st.erros > 0) await atualizarDesempenho().catch((e) => console.error('desempenho', e));
  }
  await gerarRecorrencias().catch((e) => console.error('recorrências', e));
  await sincronizarAsaas().catch(() => null);

  // Planejamento do próximo mês: cliente com conteúdo ativo e sem plano enviado → tarefa até 10 dias antes.
  const mes = proximoMes();
  const ate = new Date(`${mes}-01T12:00:00Z`);
  ate.setUTCDate(ate.getUTCDate() - 10);
  const limite = ate.toISOString().slice(0, 10);
  const semPlano = await q(
    `select c.id, c.nome from clientes c where c.status in ('ativo','implantacao')
       and (exists (select 1 from projetos p where p.cliente_id=c.id and p.tipo='conteudo' and p.status not in ('cancelado','pausado'))
            or exists (select 1 from conteudo_planos pl where pl.cliente_id=c.id and pl.mes >= to_char(current_date - interval '2 months','YYYY-MM')))
       and not exists (select 1 from conteudo_planos pl where pl.cliente_id=c.id and pl.mes=$1 and pl.status<>'rascunho')
       and current_date >= $2::date - 7`,
    [mes, limite],
  );
  for (const c of semPlano) await tarefa(`plano:${c.id}:${mes}`, `Enviar planejamento de ${nomeMes(mes)} — ${c.nome} (até ${limite.split('-').reverse().join('/')})`, c.id, `${limite} 18:00`, 'alta');

  // Contratos vencendo em 60 dias → renovar/ajustar.
  const vencendo = await q(`select id, cliente_id, numero, titulo, fim, apos_fim from contratos where status='ativo' and fim is not null and fim between current_date and current_date + 60`);
  for (const c of vencendo) await tarefa(`contrato-fim:${c.id}`, `Contrato #${c.numero} (${c.titulo}) termina em ${String(c.fim).split('-').reverse().join('/')}${c.apos_fim ? ` — depois: ${c.apos_fim}` : ''}. Renovar ou propor manutenção.`, c.cliente_id, `${c.fim} 09:00`, 'alta');

  // Implantações com prazo estourado.
  const atrasados = await q(`select id, cliente_id, nome, prazo from projetos where status in ('planejamento','andamento','homologacao','treinamento') and prazo < current_date`);
  for (const p of atrasados) await tarefa(`projeto-atraso:${p.id}:${p.prazo}`, `Implantação atrasada: ${p.nome} (prazo ${String(p.prazo).split('-').reverse().join('/')})`, p.cliente_id, null, 'urgente', p.id);

  // Chamados com prazo de resposta estourado (avisa uma vez).
  const estourados = await q(`update chamados set prazo_resposta = prazo_resposta where status='aberto' and primeira_resposta_em is null and prazo_resposta < now() and not exists (select 1 from tarefas t where t.chave_origem='sla:'||chamados.id) returning id, numero, titulo, cliente_id`);
  for (const c of estourados) {
    await tarefa(`sla:${c.id}`, `Responder chamado #${c.numero}: ${c.titulo} (prazo estourado)`, c.cliente_id, null, 'urgente');
    await avisarWide(`Chamado #${c.numero} sem resposta`, c.titulo);
  }

  // Material da equipe do cliente vencido.
  const material = await q(`select id, cliente_id, descricao, prazo from pedidos_material where status='pendente' and prazo < current_date`);
  for (const m of material) await tarefa(`material:${m.id}`, `Cobrar material do cliente: ${m.descricao}`, m.cliente_id, null, 'media');
}

export function iniciarAgendador() {
  if (process.env.AGENDADOR === '0') return;
  let volta = 0;
  const tick = () => rodar(volta++ % 4 === 0).catch((e) => console.error('agendador', e));
  setTimeout(tick, 20_000);
  setInterval(tick, 15 * 60_000);
}
