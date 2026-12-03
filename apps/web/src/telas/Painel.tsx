import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Carregando, EtiquetaCliente, Numero, Selo } from '../componentes/base';
import { data, dataHora, diaSemana, mesNome, reaisCurto } from '../formato';
import { rotulo } from '../rotulos';
import { StatusNoAr } from './Implantacoes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

function Quadro({ titulo, para, n, children, vazio }: { titulo: string; para?: string; n?: number; children: ReactNode; vazio?: boolean }) {
  return (
    <section className="bloco flex flex-col">
      <div className="flex items-center justify-between border-b border-linha px-4 py-3">
        <h2 className="text-[16px] font-semibold">{titulo}{!!n && <span className="ml-2 rounded-full bg-papel px-2 text-[12.5px] font-medium text-apoio">{n}</span>}</h2>
        {para && <Link to={para} className="flex items-center gap-1 text-[13px] text-apoio hover:text-tinta">Abrir <ArrowRight size={14} /></Link>}
      </div>
      <div className="max-h-[340px] flex-1 overflow-y-auto rolagem">{vazio ? <div className="p-6 text-center text-[13.5px] text-suave">Tudo em dia.</div> : children}</div>
    </section>
  );
}

const Linha = ({ children, para }: { children: ReactNode; para?: string }) =>
  para ? <Link to={para} className="flex items-center gap-3 border-b border-linha/60 px-4 py-2.5 text-[13.5px] last:border-0 hover:bg-papel">{children}</Link> : <div className="flex items-center gap-3 border-b border-linha/60 px-4 py-2.5 text-[13.5px] last:border-0">{children}</div>;

export function Painel() {
  const p = useQuery({ queryKey: ['painel'], queryFn: () => api<L>('/painel'), refetchInterval: 60_000 });
  if (!p.data) return <Carregando />;
  const d = p.data;
  const f = d.financeiro;
  const funil = ['novo', 'contato', 'diagnostico', 'proposta', 'negociacao'].map((e) => d.funil.find((x: L) => x.etapa === e) ?? { etapa: e, n: 0, valor: 0 });
  const foraDoAr = d.projetos.filter((x: L) => x.monitor?.online === false);
  const maxRec = Math.max(1, ...d.receitaMeses.map((m: L) => Number(m.recebido)));
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-[28px] font-semibold">Bom dia de trabalho, Wil</h1>
        <p className="mt-1 text-apoio">Resumo de {mesNome(d.mes)}</p>
      </div>

      {foraDoAr.length > 0 && (
        <div className="mb-5 flex items-center gap-3 rounded-bloco border border-wide/30 bg-wide-claro px-4 py-3 text-wide-escuro">
          <AlertTriangle size={18} />
          <span><b>Fora do ar:</b> {foraDoAr.map((x: L) => x.nome).join(', ')}</span>
          <Link to="/implantacoes" className="ml-auto text-[13px] underline">Ver</Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Numero rotulo="Receita recorrente" valor={reaisCurto(f.mrr_total)} sub={`${f.recorrencias} contratos + SaaS ${reaisCurto(f.mrr_saas)}`} />
        <Numero rotulo="A receber no mês" valor={reaisCurto(f.a_receber_mes)} />
        <Numero rotulo="Recebido no mês" valor={reaisCurto(f.recebido_mes)} destaque="bom" />
        <Numero rotulo="Atrasado" valor={reaisCurto(f.atrasado)} sub={`${f.atrasadas} cobrança(s)`} destaque={f.atrasado > 0 ? 'ruim' : undefined} />
        <Numero rotulo="Margem do mês (estimada)" valor={reaisCurto(f.mrr_total - f.custo_mes)} sub={`custos ${reaisCurto(f.custo_mes)}${f.sem_nota > 0 ? ` · ${f.sem_nota} sem NF` : ''}`} />
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <Quadro titulo="Implantações" para="/implantacoes" n={d.projetos.length} vazio={!d.projetos.length}>
          {d.projetos.map((x: L) => {
            const tot = Number(x.total) + Number(x.modulos_total);
            const feito = Number(x.feitas) + Number(x.modulos_prontos);
            const pct = tot ? Math.round((feito / tot) * 100) : 0;
            return (
              <Linha key={x.id} para={`/implantacoes/${x.id}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><span className="truncate font-medium">{x.nome}</span><StatusNoAr m={x.monitor} mini /></div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-1.5 flex-1 rounded-full bg-papel"><div className="h-1.5 rounded-full bg-wide" style={{ width: `${pct}%` }} /></div>
                    <span className="valor text-[12px] text-apoio">{pct}%</span>
                  </div>
                </div>
                {x.atrasado && <span className="text-[12px] font-medium text-wide">atrasado</span>}
              </Linha>
            );
          })}
        </Quadro>

        <Quadro titulo="Aprovações pendentes" para="/conteudo" n={d.aprovacoes.length} vazio={!d.aprovacoes.length && !d.planosPendentes.length}>
          {d.planosPendentes.map((x: L) => (
            <Linha key={x.id} para="/conteudo">
              <EtiquetaCliente nome={x.cliente_nome} cor={x.cliente_cor} />
              <span className="flex-1 truncate text-apoio">Planejamento {mesNome(x.mes)}</span>
              <span className={`text-[12px] ${x.enviar_ate < new Date().toISOString().slice(0, 10) ? 'font-medium text-wide' : 'text-suave'}`}>enviar até {data(x.enviar_ate)}</span>
            </Linha>
          ))}
          {d.aprovacoes.map((x: L) => (
            <Linha key={x.id} para="/conteudo">
              <EtiquetaCliente nome={x.cliente_nome} cor={x.cliente_cor} />
              <span className="flex-1 truncate">{x.titulo}</span>
              <Selo grupo="post" v={x.status} pequeno />
            </Linha>
          ))}
        </Quadro>

        <Quadro titulo="Chamados abertos" para="/suporte" n={d.chamados.length} vazio={!d.chamados.length}>
          {d.chamados.map((x: L) => (
            <Linha key={x.id} para={`/suporte/${x.id}`}>
              <span className="valor text-[12px] text-suave">#{x.numero}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate">{x.titulo}</div>
                <div className="text-[12px] text-suave">{x.cliente_nome ?? 'sem cliente'}</div>
              </div>
              {x.estourado ? <span className="text-[12px] font-semibold text-wide">prazo estourado</span> : <Selo grupo="prioridade" v={x.prioridade} pequeno />}
            </Linha>
          ))}
        </Quadro>

        <Quadro titulo="Tarefas" para="/tarefas" n={d.tarefas.length} vazio={!d.tarefas.length}>
          {d.tarefas.map((x: L) => (
            <Linha key={x.id} para="/tarefas">
              <span className={`h-2 w-2 shrink-0 rounded-full ${x.prioridade === 'urgente' ? 'bg-wide' : x.prioridade === 'alta' ? 'bg-alerta' : 'bg-linha'}`} />
              <span className="flex-1 truncate">{x.titulo}</span>
              {x.prazo && <span className={`text-[12px] ${new Date(x.prazo) < new Date() ? 'font-medium text-wide' : 'text-suave'}`}>{dataHora(x.prazo)}</span>}
            </Linha>
          ))}
        </Quadro>

        <Quadro titulo="Posts da semana" para="/conteudo" n={d.postsSemana.length} vazio={!d.postsSemana.length}>
          {d.postsSemana.map((x: L) => (
            <Linha key={x.id} para="/conteudo">
              <span className="w-14 text-[12px] text-apoio">{diaSemana(x.data)} {data(x.data).slice(0, 5)}</span>
              <EtiquetaCliente nome={x.cliente_nome} cor={x.cliente_cor} />
              <span className="flex-1 truncate text-apoio">{x.titulo}</span>
              <Selo grupo="post" v={x.status} pequeno />
            </Linha>
          ))}
        </Quadro>

        <Quadro titulo="Funil comercial" para="/comercial">
          {funil.map((x: L) => (
            <Linha key={x.etapa}>
              <span className="flex-1">{rotulo('lead', x.etapa)}</span>
              <span className="valor text-apoio">{x.n}</span>
              <span className="valor w-24 text-right text-[12.5px] text-suave">{Number(x.valor) ? reaisCurto(x.valor) : ''}</span>
            </Linha>
          ))}
        </Quadro>

        <Quadro titulo="Contratos terminando (60 dias)" para="/contratos" n={d.contratosVencendo.length} vazio={!d.contratosVencendo.length}>
          {d.contratosVencendo.map((x: L) => (
            <Linha key={x.id} para={`/contratos/${x.id}`}>
              <EtiquetaCliente nome={x.cliente_nome} cor={x.cliente_cor} />
              <span className="flex-1 truncate text-apoio">{x.titulo}</span>
              <span className="text-[12px] text-wide">{data(x.fim)}</span>
            </Linha>
          ))}
        </Quadro>

        <Quadro titulo="Material pendente dos clientes" n={d.materiais.length} vazio={!d.materiais.length} para="/conteudo">
          {d.materiais.map((x: L) => (
            <Linha key={x.id}>
              <EtiquetaCliente nome={x.cliente_nome} cor={x.cliente_cor} />
              <span className="flex-1 truncate text-apoio">{x.descricao}</span>
              {x.prazo && <span className="text-[12px] text-suave">{data(x.prazo)}</span>}
            </Linha>
          ))}
        </Quadro>

        <Quadro titulo="Recebido por mês" para="/financeiro">
          <div className="flex h-[180px] items-end gap-3 px-5 pb-4 pt-6">
            {d.receitaMeses.length === 0 && <div className="m-auto text-[13px] text-suave">Sem pagamentos ainda.</div>}
            {d.receitaMeses.map((m: L) => (
              <div key={m.mes} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="valor text-[11px] text-apoio">{reaisCurto(m.recebido)}</span>
                <div className="w-full rounded-t-md bg-wide" style={{ height: `${(Number(m.recebido) / maxRec) * 110}px` }} />
                <span className="text-[11.5px] text-suave">{mesNome(m.mes).slice(0, 3).toLowerCase()}</span>
              </div>
            ))}
          </div>
        </Quadro>
      </div>
      <p className="mt-6 text-[12.5px] text-suave">Receita recorrente = mensalidades ativas + assinaturas SaaS.</p>
    </div>
  );
}
