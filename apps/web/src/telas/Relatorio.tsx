import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Carregando, Selo } from '../componentes/base';
import { data, horas, mesAtual, mesNome, reais } from '../formato';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

/** Relatório mensal para mandar ao cliente (imprimir em PDF). */
export function Relatorio() {
  const { id } = useParams();
  const [b] = useSearchParams();
  const mes = b.get('mes') ?? mesAtual();
  const q = useQuery({ queryKey: ['relatorio', id, mes], queryFn: () => api<L>(`/relatorio/${id}?mes=${mes}`) });
  if (!q.data) return <Carregando />;
  const r = q.data;
  const publicados = r.posts.filter((p: L) => ['publicado', 'agendado'].includes(p.status)).length;
  const invest = r.campanhas.reduce((a: number, c: L) => a + c.investido_centavos, 0);
  const result = r.campanhas.reduce((a: number, c: L) => a + c.resultados, 0);
  return (
    <div className="mx-auto max-w-3xl bg-white p-10 print:p-0">
      <div className="mb-8 flex items-center justify-between print:hidden">
        <span className="text-apoio">Use "Salvar como PDF" na janela de impressão.</span>
        <button className="btn-principal" onClick={() => print()}><Printer size={15} /> Imprimir / PDF</button>
      </div>
      <header className="mb-8 flex items-end justify-between border-b-4 pb-4" style={{ borderColor: r.cliente.cor }}>
        <div>
          <div className="text-[13px] uppercase tracking-widest text-apoio">Relatório mensal</div>
          <h1 className="text-[34px] font-semibold">{r.cliente.nome}</h1>
          <div className="text-[16px] text-apoio">{mesNome(r.mes)}</div>
        </div>
        <div className="text-right text-[13px]"><b>Wide</b> <span className="text-wide">|</span> Inteligência Comercial</div>
      </header>
      <section className="mb-8 grid grid-cols-4 gap-3">
        {[['Posts no mês', r.posts.length], ['Publicados/agendados', publicados], ['Chamados atendidos', r.chamados.length], ['Horas dedicadas', horas(r.horas)]].map(([t, v]) => (
          <div key={t as string} className="rounded-xl border border-linha p-3"><div className="text-[12px] text-apoio">{t}</div><div className="valor text-[22px] font-semibold">{v}</div></div>
        ))}
      </section>
      {r.projetos.length > 0 && <Secao titulo="Implantações">{r.projetos.map((p: L) => <Item key={p.nome} a={p.nome} b={`${Number(p.total) ? Math.round((Number(p.feitas) / Number(p.total)) * 100) : 0}% das etapas`} c={<Selo grupo="projeto" v={p.status} pequeno />} />)}</Secao>}
      {r.posts.length > 0 && <Secao titulo="Conteúdo">{r.posts.map((p: L, i: number) => <Item key={i} a={`${data(p.data)} · ${p.titulo}`} b={p.tema} c={<Selo grupo="post" v={p.status} pequeno />} />)}</Secao>}
      {r.campanhas.length > 0 && (
        <Secao titulo="Tráfego pago">
          {r.campanhas.map((c: L) => <Item key={c.id} a={c.nome} b={`${reais(c.investido_centavos)} · ${c.resultados} ${c.resultado_nome ?? ''}`} c={c.resultados ? `${reais(Math.round(c.investido_centavos / c.resultados))}/resultado` : ''} />)}
          <div className="mt-2 text-[13px] text-apoio">Total: {reais(invest)} investidos, {result} resultados.</div>
        </Secao>
      )}
      {r.chamados.length > 0 && <Secao titulo="Suporte">{r.chamados.map((c: L) => <Item key={c.numero} a={`#${c.numero} ${c.titulo}`} b={data(c.criado_em)} c={<Selo grupo="chamado" v={c.status} pequeno />} />)}</Secao>}
      {r.atividades.length > 0 && <Secao titulo="O que aconteceu">{r.atividades.slice(-25).map((a: L, i: number) => <div key={i} className="py-1 text-[13.5px]">{data(a.em)} — {a.texto}</div>)}</Secao>}
    </div>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <section className="mb-7 break-inside-avoid"><h2 className="mb-2 text-[19px] font-semibold">{titulo}</h2><div className="divide-y divide-linha">{children}</div></section>;
}
function Item({ a, b, c }: { a: React.ReactNode; b?: React.ReactNode; c?: React.ReactNode }) {
  return <div className="flex items-center gap-3 py-1.5 text-[14px]"><span className="flex-1">{a}</span>{b && <span className="text-apoio">{b}</span>}{c}</div>;
}
