import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Link2, Pencil, Plus, RefreshCw, Trash2, Unplug } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { dataHora, quando } from '../formato';
import { useAviso } from './ui';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

/** Mesmas cores de situação dos sistemas dos clientes. */
const COR: Record<string, string> = {
  ok: 'bg-ok-claro text-ok',
  andamento: 'bg-[#E8F0FE] text-[#2563EB]',
  pendente: 'bg-wide-claro text-wide-escuro',
  atencao: 'bg-alerta-claro text-alerta',
  opcional: 'bg-papel text-apoio',
  na: 'bg-papel text-apoio',
};
const FEITO = (s: string) => s === 'ok' || s === 'na';

export function Etiqueta({ status, rotulo }: { status: string; rotulo: string }) {
  return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${COR[status] ?? COR.pendente}`}>{rotulo}</span>;
}

function Barra({ feitos, total }: { feitos: number; total: number }) {
  const pct = total ? Math.round((feitos / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-papel"><div className="h-2 rounded-full bg-wide" style={{ width: `${pct}%` }} /></div>
      <span className="valor text-[13px] font-semibold">{feitos}/{total} · {pct}%</span>
    </div>
  );
}

/** Passo a passo lido ao vivo do sistema do cliente, no mesmo formato da tela de Implantação de lá. */
export function ImplantacaoSistema({ id }: { id: string }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [tudo, setTudo] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['implantacao', id], queryFn: () => api<L>(`/projetos/${id}/implantacao`), refetchInterval: 30_000 });
  if (!q.data) return <div className="bloco p-4 text-[13.5px] text-suave">Lendo o sistema…</div>;
  if (!q.data.ponte) return <LigarPonte id={id} />;
  const r = q.data.retrato as L | null;
  const marcar = async (chave: string, valor: string, nota?: string | null) => {
    setOcupado(chave);
    try {
      const novo = await api<L>(`/projetos/${id}/implantacao/${encodeURIComponent(chave)}`, { body: { valor, nota } });
      qc.setQueryData(['implantacao', id], novo);
      qc.invalidateQueries({ queryKey: ['r', 'projetos'] });
      qc.invalidateQueries({ queryKey: ['projeto', id] });
    } catch (e) {
      avisar((e as Error).message, 'erro');
    } finally {
      setOcupado(null);
    }
  };
  const simNao = r?.opcoes?.length === 2 && r.opcoes.some((o: L) => o.valor === 'ok');
  return (
    <div className="bloco p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[16px] font-semibold">Implantação no {r?.sistema ?? 'sistema'}</h3>
          <p className="text-[12.5px] text-apoio">Os mesmos passos da tela de Implantação do sistema. O que você marca aqui muda lá, e o que marcam lá aparece aqui.</p>
        </div>
        <div className="flex items-center gap-2">
          {r?.tela && <a className="btn-leve py-1.5 text-[13px]" href={r.tela} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Abrir no site</a>}
          <button className="btn-fantasma px-2 py-1 text-[13px]" onClick={() => q.refetch()} title="Ler de novo"><RefreshCw size={14} className={q.isFetching ? 'animate-spin' : ''} /></button>
        </div>
      </div>
      {q.data.erro && <p className="mt-2 rounded-lg bg-wide-claro px-3 py-2 text-[13px] text-wide-escuro">Não consegui ler o sistema agora ({q.data.erro}). Mostrando a última leitura{q.data.lido_em ? `, de ${dataHora(q.data.lido_em)}` : ''}.</p>}
      {r && (
        <>
          <div className="mt-3"><Barra feitos={r.feitos} total={r.total} /></div>
          <div className="mt-2 flex items-center justify-between text-[12px] text-suave">
            <span>Lido {quando(q.data.lido_em)}</span>
            <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-wide" checked={tudo} onChange={(e) => setTudo(e.target.checked)} /> Mostrar também o que já está pronto</label>
          </div>
          <div className="mt-3 space-y-3">
            {r.grupos.map((g: L) => {
              const itens = g.itens.filter((i: L) => tudo || !FEITO(i.status));
              const feitos = g.itens.filter((i: L) => FEITO(i.status)).length;
              if (!itens.length) return (
                <div key={g.nome} className="flex items-center justify-between rounded-xl bg-papel px-3 py-2 text-[13.5px]"><span className="font-medium">{g.nome}</span><span className="text-ok">tudo pronto ({feitos})</span></div>
              );
              return (
                <div key={g.nome} className="rounded-xl border border-linha">
                  <div className="flex items-center justify-between border-b border-linha bg-papel/60 px-3 py-2">
                    <span className="text-[14px] font-semibold">{g.nome}</span>
                    <span className="text-[12px] text-apoio">{feitos} de {g.itens.length} prontos</span>
                  </div>
                  {g.dica && <p className="px-3 pt-2 text-[12.5px] text-apoio">{g.dica}</p>}
                  {itens.map((i: L, n: number) => (
                    <div key={i.chave} className={`flex items-start gap-3 px-3 py-2.5 ${n ? 'border-t border-dashed border-linha' : ''}`}>
                      <span className="mt-0.5 w-5 shrink-0 text-right text-[12px] text-suave">{n + 1}.</span>
                      <div className="min-w-0 flex-1">
                        <div className={`text-[14px] font-medium ${FEITO(i.status) ? 'text-apoio' : ''}`}>{i.titulo}</div>
                        {i.descricao && <div className="text-[13px] text-apoio">{i.descricao}</div>}
                        {i.detalhe && <div className={`text-[12.5px] ${FEITO(i.status) ? 'text-apoio' : 'text-wide'}`}>{i.detalhe}</div>}
                        {i.nota && <div className="text-[12.5px] text-apoio">Obs.: {i.nota}</div>}
                        {i.por && <div className="text-[12px] text-suave">{FEITO(i.status) ? 'Confirmado' : 'Atualizado'} por {i.por}{i.em ? ` em ${dataHora(i.em)}` : ''}</div>}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                        {i.link && !FEITO(i.status) && <a className="btn-leve px-2.5 py-1 text-[12.5px]" href={i.link} target="_blank" rel="noreferrer">Resolver</a>}
                        {i.editavel && (simNao ? (
                          <label className="flex items-center gap-1 text-[12.5px]"><input type="checkbox" className="accent-wide" disabled={ocupado === i.chave} checked={i.status === 'ok'} onChange={(e) => marcar(i.chave, e.target.checked ? 'ok' : 'pendente')} /> Feito</label>
                        ) : (
                          <>
                            <select className="rounded-lg border border-linha bg-white px-2 py-1 text-[12.5px]" disabled={ocupado === i.chave} value={i.valor} onChange={(e) => marcar(i.chave, e.target.value)}>
                              {r.opcoes.map((o: L) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                            </select>
                            <button title="Observação" onClick={() => { const o = prompt('Observação (aparece nos dois sistemas)', i.nota ?? ''); if (o !== null) marcar(i.chave, i.valor, o); }}><Pencil size={14} className="text-suave" /></button>
                          </>
                        ))}
                        <Etiqueta status={i.status} rotulo={i.rotulo} />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <div className="mt-3 text-right">
            <button className="text-[12px] text-suave hover:text-tinta" onClick={async () => { if (confirm('Desligar este projeto do sistema? Os passos param de aparecer aqui (no site nada muda).')) { await api(`/projetos/${id}/implantacao/ponte`, { method: 'DELETE' }); q.refetch(); } }}><Unplug size={12} className="inline" /> desligar do sistema</button>
          </div>
        </>
      )}
    </div>
  );
}

function LigarPonte({ id }: { id: string }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [aberto, setAberto] = useState(false);
  const [url, setUrl] = useState('');
  const [chave, setChave] = useState('');
  if (!aberto) return (
    <button className="bloco flex w-full items-center gap-2 p-3 text-left text-[13.5px] text-apoio hover:text-tinta" onClick={() => setAberto(true)}><Link2 size={15} /> Ligar à tela de Implantação do sistema do cliente (os passos ficam iguais e sincronizados)</button>
  );
  return (
    <form className="bloco space-y-2 p-4" onSubmit={async (e) => {
      e.preventDefault();
      try {
        await api(`/projetos/${id}/implantacao/ponte`, { body: { url, chave } });
        qc.invalidateQueries({ queryKey: ['implantacao', id] });
      } catch (er) { avisar((er as Error).message, 'erro'); }
    }}>
      <h3 className="text-[15px] font-semibold">Ligar ao sistema</h3>
      <input className="campo" placeholder="https://aritana.wideic.com/api/hub/implantacao" value={url} onChange={(e) => setUrl(e.target.value)} required />
      <input className="campo" placeholder="Chave (HUB_CHAVE do .env do sistema)" value={chave} onChange={(e) => setChave(e.target.value)} required />
      <div className="flex gap-2"><button className="btn-principal">Ligar</button><button type="button" className="btn-leve" onClick={() => setAberto(false)}>Cancelar</button></div>
    </form>
  );
}

const PROX: Record<string, string> = { pendente: 'andamento', andamento: 'pronto', pronto: 'pendente' };
const ROT: Record<string, string> = { pendente: 'Falta', andamento: 'Fazendo', pronto: 'Pronto' };
const COR_MOD: Record<string, string> = { pendente: 'pendente', andamento: 'andamento', pronto: 'ok' };

/** Entregas da Wide (lista do Hub), no mesmo formato: agrupadas, numeradas, com descrição e situação. */
export function EntregasWide({ id, modulos, mudar }: { id: string; modulos: L[]; mudar: (b: L) => Promise<void> }) {
  const [tudo, setTudo] = useState(false);
  const [novo, setNovo] = useState('');
  const [grupo, setGrupo] = useState('');
  const grupos = [...new Set(modulos.map((m) => m.grupo || 'Entregas'))];
  const feitos = modulos.filter((m) => m.status === 'pronto').length;
  return (
    <div className="bloco p-4">
      <h3 className="text-[16px] font-semibold">Entregas da Wide para finalizar</h3>
      <p className="text-[12.5px] text-apoio">O que a Wide ainda desenvolve ou entrega neste projeto. Escolha a situação de cada passo; o lápis edita título, grupo e explicação.</p>
      {modulos.length > 0 && <div className="mt-3"><Barra feitos={feitos} total={modulos.length} /></div>}
      <div className="mt-2 text-right text-[12px] text-suave"><label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-wide" checked={tudo} onChange={(e) => setTudo(e.target.checked)} /> Mostrar também o que já está pronto</label></div>
      <div className="mt-2 space-y-3">
        {grupos.map((g) => {
          const todos = modulos.filter((m) => (m.grupo || 'Entregas') === g);
          const itens = todos.filter((m) => tudo || m.status !== 'pronto');
          const prontos = todos.length - todos.filter((m) => m.status !== 'pronto').length;
          if (!itens.length) return <div key={g} className="flex items-center justify-between rounded-xl bg-papel px-3 py-2 text-[13.5px]"><span className="font-medium">{g}</span><span className="text-ok">tudo pronto ({prontos})</span></div>;
          return (
            <div key={g} className="rounded-xl border border-linha">
              <div className="flex items-center justify-between border-b border-linha bg-papel/60 px-3 py-2"><span className="text-[14px] font-semibold">{g}</span><span className="text-[12px] text-apoio">{prontos} de {todos.length} prontos</span></div>
              {itens.map((m, n) => (
                <div key={m.id} className={`group flex items-start gap-3 px-3 py-2.5 ${n ? 'border-t border-dashed border-linha' : ''}`}>
                  <span className="mt-0.5 w-5 shrink-0 text-right text-[12px] text-suave">{n + 1}.</span>
                  <div className="min-w-0 flex-1">
                    <div className={`text-[14px] font-medium ${m.status === 'pronto' ? 'text-apoio' : ''}`}>{m.nome}</div>
                    {m.descricao && <div className="text-[13px] text-apoio">{m.descricao}</div>}
                    {m.obs && <div className="text-[12.5px] text-apoio">Obs.: {m.obs}</div>}
                    {m.pronto_em && <div className="text-[12px] text-suave">Pronto em {m.pronto_em.split('-').reverse().join('/')}</div>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <select className="rounded-lg border border-linha bg-white px-2 py-1 text-[12.5px]" value={m.status} onChange={(e) => mudar({ acao: 'status', modulo_id: m.id, status: e.target.value })}>
                      {Object.entries(ROT).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                    </select>
                    <button className="opacity-60 group-hover:opacity-100" title="Editar" onClick={() => {
                      const nome = prompt('Passo', m.nome); if (nome === null) return;
                      const gr = prompt('Grupo (ex.: Notas fiscais, Financeiro, Treinamento)', m.grupo ?? ''); if (gr === null) return;
                      const d = prompt('Explicação do passo (o que precisa acontecer)', m.descricao ?? ''); if (d === null) return;
                      mudar({ acao: 'status', modulo_id: m.id, nome_novo: nome, grupo: gr.trim() || null, descricao: d.trim() || null });
                    }}><Pencil size={14} className="text-suave" /></button>
                    <button className="opacity-0 group-hover:opacity-100" title="Remover" onClick={() => confirm('Remover este passo?') && mudar({ acao: 'remover', modulo_id: m.id })}><Trash2 size={14} className="text-suave" /></button>
                    <Etiqueta status={COR_MOD[m.status]} rotulo={ROT[m.status]} />
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); const nomes = novo.split('\n').map((x) => x.trim()).filter(Boolean); if (nomes.length) mudar({ acao: 'varios', nomes, grupo: grupo.trim() || null }); setNovo(''); }}>
        <input className="campo py-2" placeholder="Novo passo (ex.: Emissão de NF-e)" value={novo} onChange={(e) => setNovo(e.target.value)} />
        <input className="campo w-44 py-2" placeholder="Grupo" list={`grupos-${id}`} value={grupo} onChange={(e) => setGrupo(e.target.value)} />
        <datalist id={`grupos-${id}`}>{grupos.map((g) => <option key={g} value={g} />)}</datalist>
        <button className="btn-leve"><Plus size={15} /></button>
      </form>
    </div>
  );
}

export { PROX };
