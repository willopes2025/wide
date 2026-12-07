import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, ArrowRight, CheckCircle2, ExternalLink, Flame, Leaf, ListOrdered, Sparkles, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Cabecalho, Carregando, EtiquetaCliente } from '../componentes/base';
import { Etiqueta } from '../componentes/passos';
import { useAviso } from '../componentes/ui';
import { data } from '../formato';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;
type P = 'urgente' | 'importante' | 'circunstancial';

const PRI: Record<P, { t: string; icone: typeof Flame; cor: string; fundo: string; dica: string }> = {
  urgente: { t: 'Urgente', icone: Flame, cor: 'text-wide', fundo: 'bg-wide-claro border-wide/30', dica: 'Trava venda, nota, recebimento, a virada ou traz risco.' },
  importante: { t: 'Importante', icone: Star, cor: 'text-alerta', fundo: 'bg-alerta-claro border-alerta/30', dica: 'Precisa para entregar completo, mas não trava hoje.' },
  circunstancial: { t: 'Circunstancial', icone: Leaf, cor: 'text-apoio', fundo: 'bg-papel border-linha', dica: 'Opcional, melhoria ou depende de uma ocasião.' },
};
const ORDEM: P[] = ['urgente', 'importante', 'circunstancial'];

export function Fila() {
  const qc = useQueryClient();
  const avisar = useAviso();
  const fila = useQuery({ queryKey: ['fila'], queryFn: () => api<L>('/fila') });
  const [filtro, setFiltro] = useState<P | 'todas'>('todas');
  const [cliente, setCliente] = useState('');
  const [pulados, setPulados] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [verAdiadas, setVerAdiadas] = useState(false);

  const itens: L[] = fila.data?.itens ?? [];
  const clientes = useMemo(() => [...new Set(itens.map((i) => i.cliente || i.projeto))], [itens]);
  const ativos = itens.filter((i) => !i.adiado_ate && (filtro === 'todas' || i.prioridade === filtro) && (!cliente || (i.cliente || i.projeto) === cliente));
  const naFila = [...ativos.filter((i) => !pulados.includes(i.id)), ...ativos.filter((i) => pulados.includes(i.id))];
  const atual = naFila[0];

  const recarregar = () => qc.invalidateQueries({ queryKey: ['fila'] });
  const rodar = async (fn: () => Promise<unknown>, ok?: string) => {
    setOcupado(true);
    try { await fn(); if (ok) avisar(ok); await recarregar(); } catch (e) { avisar((e as Error).message, 'erro'); } finally { setOcupado(false); }
  };
  const caminho = (i: L) => `/fila/${i.projeto_id}/${encodeURIComponent(i.chave)}`;
  const situacao = (i: L, valor: string) => rodar(() => api(`${caminho(i)}/situacao`, { body: { valor } }), 'Atualizado (vale no sistema da loja também).');
  const prioridade = (i: L, p: P) => rodar(() => api(caminho(i), { method: 'PATCH', body: { prioridade: p } }));
  const adiar = (i: L, dias: number | null) => rodar(() => api(caminho(i), { method: 'PATCH', body: { adiar_dias: dias } }), dias ? `Volta para a fila em ${dias} dia(s).` : 'De volta à fila.');
  const feito = (i: L) => (i.origem === 'hub' ? 'pronto' : i.opcoes.find((o: L) => ['ok', 'concluido'].includes(o.valor))?.valor);

  if (fila.isLoading) return <Carregando texto="Montando a fila (classificando o que é novo)…" />;
  const t = fila.data?.totais ?? {};
  return (
    <div>
      <Cabecalho
        titulo="Fila de pendências"
        sub="O que falta nas implantações de todas as lojas, em ordem de tratar: primeiro o urgente, depois o importante, por último o circunstancial."
        acoes={<button className="btn-leve" disabled={ocupado} onClick={() => confirm('Refazer a classificação automática? O que você escolheu à mão continua igual.') && rodar(() => api('/fila/reclassificar', { method: 'POST' }), 'Classificação refeita.')}><Sparkles size={15} /> Reclassificar</button>}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {ORDEM.map((p) => {
          const c = PRI[p];
          const I = c.icone;
          return (
            <button key={p} onClick={() => { setFiltro(filtro === p ? 'todas' : p); setPulados([]); }} className={`rounded-bloco border p-4 text-left transition ${c.fundo} ${filtro === p ? 'ring-2 ring-tinta/20' : ''}`}>
              <div className={`flex items-center gap-2 text-[14px] font-semibold ${c.cor}`}><I size={16} /> {c.t}</div>
              <div className="valor mt-1 text-[28px] font-bold">{t[p] ?? 0}</div>
              <div className="text-[12.5px] text-apoio">{c.dica}</div>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-apoio">Loja:</span>
        <button className={`rounded-full px-3 py-1 ${!cliente ? 'bg-tinta text-white' : 'bg-white border border-linha'}`} onClick={() => setCliente('')}>Todas</button>
        {clientes.map((c) => <button key={c} className={`rounded-full px-3 py-1 ${cliente === c ? 'bg-tinta text-white' : 'bg-white border border-linha'}`} onClick={() => { setCliente(c); setPulados([]); }}>{c}</button>)}
      </div>

      {/* uma por vez */}
      <div className="mt-4">
        {!atual ? (
          <div className="bloco grid place-items-center p-10 text-center">
            <CheckCircle2 size={36} className="text-ok" />
            <p className="mt-2 text-[16px] font-semibold">Nada {filtro === 'todas' ? '' : PRI[filtro].t.toLowerCase() + ' '}pendente aqui.</p>
            {t.adiadas > 0 && <p className="text-[13px] text-apoio">{t.adiadas} adiada(s) para depois.</p>}
          </div>
        ) : (
          <div className={`rounded-bloco border-2 bg-white p-5 shadow-sm ${atual.prioridade === 'urgente' ? 'border-wide/40' : atual.prioridade === 'importante' ? 'border-alerta/40' : 'border-linha'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-apoio">
              <span className="flex items-center gap-2">
                <span className={`flex items-center gap-1 font-semibold ${PRI[atual.prioridade as P].cor}`}>{(() => { const I = PRI[atual.prioridade as P].icone; return <I size={14} />; })()} {PRI[atual.prioridade as P].t}</span>
                · Próxima da fila · 1 de {naFila.length}
              </span>
              <span className="flex items-center gap-2"><EtiquetaCliente nome={atual.cliente} cor={atual.cliente_cor} /> <Link to={`/implantacoes/${atual.projeto_id}`} className="hover:text-tinta">{atual.projeto}</Link></span>
            </div>
            <div className="mt-3 text-[12.5px] font-medium uppercase tracking-wide text-suave">{atual.grupo}{atual.origem === 'hub' ? ' · entrega da Wide' : ''}</div>
            <h2 className="mt-0.5 text-[22px] font-semibold leading-snug">{atual.titulo}</h2>
            {atual.descricao && <p className="mt-1 text-[14.5px] text-apoio">{atual.descricao}</p>}
            {atual.detalhe && <p className="mt-1 text-[14px] text-wide">{atual.detalhe}</p>}
            {atual.motivo && <p className="mt-2 text-[12.5px] text-suave">Por que {PRI[atual.prioridade as P].t.toLowerCase()}: {atual.motivo}</p>}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {atual.link && <a className="btn-principal" href={atual.link} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Resolver no sistema</a>}
              {atual.editavel && feito(atual) && <button className={atual.link ? 'btn-leve' : 'btn-principal'} disabled={ocupado} onClick={() => situacao(atual, feito(atual))}><CheckCircle2 size={15} /> Marcar como feito</button>}
              {atual.editavel && (
                <select className="rounded-lg border border-linha bg-white px-2 py-2 text-[13px]" disabled={ocupado} value={atual.valor} onChange={(e) => situacao(atual, e.target.value)}>
                  {atual.opcoes.map((o: L) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                </select>
              )}
              <button className="btn-leve" onClick={() => setPulados([...pulados.filter((x) => x !== atual.id), atual.id])}><ArrowRight size={15} /> Pular por agora</button>
              <button className="btn-leve" disabled={ocupado} onClick={() => adiar(atual, 1)}><AlarmClock size={15} /> Amanhã</button>
              <button className="btn-leve" disabled={ocupado} onClick={() => adiar(atual, 7)}>Daqui 1 semana</button>
            </div>
            {!atual.editavel && atual.origem === 'sistema' && <p className="mt-2 text-[12.5px] text-suave">Este item o próprio sistema confere: some da fila quando os dados estiverem certos.</p>}
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-linha pt-3 text-[12.5px] text-apoio">
              Não é isso? Mudar para:
              {ORDEM.filter((p) => p !== atual.prioridade).map((p) => <button key={p} disabled={ocupado} className={`rounded-full border px-2.5 py-0.5 ${PRI[p].fundo} ${PRI[p].cor}`} onClick={() => prioridade(atual, p)}>{PRI[p].t}</button>)}
            </div>
          </div>
        )}
      </div>

      {/* a fila inteira */}
      <div className="mt-6">
        <h3 className="mb-2 flex items-center gap-2 text-[15px] font-semibold"><ListOrdered size={16} /> A fila inteira</h3>
        {ORDEM.filter((p) => filtro === 'todas' || filtro === p).map((p) => {
          const lista = naFila.filter((i) => i.prioridade === p);
          if (!lista.length) return null;
          return (
            <div key={p} className="mb-4">
              <div className={`mb-1 text-[13px] font-semibold ${PRI[p].cor}`}>{PRI[p].t} · {lista.length}</div>
              <div className="bloco divide-y divide-linha">
                {lista.map((i) => (
                  <div key={i.id} className={`flex items-center gap-3 px-3 py-2 ${i.id === atual?.id ? 'bg-papel' : ''}`}>
                    <span className="w-6 shrink-0 text-right text-[12px] text-suave">{naFila.indexOf(i) + 1}.</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-medium">{i.titulo}</div>
                      <div className="truncate text-[12px] text-apoio">{i.cliente || i.projeto} › {i.grupo}{i.detalhe ? ` · ${i.detalhe}` : ''}</div>
                    </div>
                    <select className="rounded-lg border border-linha bg-white px-1.5 py-0.5 text-[12px]" value={i.prioridade} disabled={ocupado} onChange={(e) => prioridade(i, e.target.value as P)}>
                      {ORDEM.map((o) => <option key={o} value={o}>{PRI[o].t}</option>)}
                    </select>
                    <Etiqueta status={i.status === 'pendente' ? 'pendente' : i.status} rotulo={i.rotulo} />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        {t.adiadas > 0 && (
          <div>
            <button className="text-[13px] text-apoio hover:text-tinta" onClick={() => setVerAdiadas(!verAdiadas)}><AlarmClock size={13} className="inline" /> {t.adiadas} adiada(s) {verAdiadas ? '▲' : '▼'}</button>
            {verAdiadas && (
              <div className="bloco mt-2 divide-y divide-linha">
                {itens.filter((i) => i.adiado_ate).map((i) => (
                  <div key={i.id} className="flex items-center gap-3 px-3 py-2 text-[13px]">
                    <div className="min-w-0 flex-1 truncate">{i.titulo} <span className="text-apoio">· {i.cliente || i.projeto}</span></div>
                    <span className="text-apoio">volta {data(i.adiado_ate)}</span>
                    <button className="btn-leve px-2 py-0.5 text-[12px]" onClick={() => adiar(i, null)}>Trazer de volta</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
