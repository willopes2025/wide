import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Circle, CircleDot, ExternalLink, GitCommit, Globe, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { BotaoAcao, Cabecalho, CampoDef, Carregando, EditarRegistro, EtiquetaCliente, Selo } from '../componentes/base';
import { useAviso } from '../componentes/ui';
import { data, dataHora, horas, quando } from '../formato';
import { cor, opcoes } from '../rotulos';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

export const CAMPOS_PROJETO: CampoDef[] = [
  { k: 'cliente_id', r: 'Cliente', tipo: 'cliente', obrigatorio: true },
  { k: 'nome', r: 'Nome da implantação', obrigatorio: true },
  { k: 'tipo', r: 'Tipo', tipo: 'opcoes', grupo: 'tipoProjeto', obrigatorio: true },
  { k: 'status', r: 'Status', tipo: 'opcoes', grupo: 'projeto', obrigatorio: true },
  { k: 'inicio', r: 'Início', tipo: 'data' },
  { k: 'prazo', r: 'Prazo de entrega', tipo: 'data' },
  { k: 'entregue_em', r: 'Entregue em', tipo: 'data' },
  { k: 'fim_suporte', r: 'Fim do suporte', tipo: 'data' },
  { k: 'subdominio', r: 'Endereço / subdomínio', ajuda: 'Ex.: aritana.wideic.com' },
  { k: 'url_status', r: 'Endereço para conferir se está no ar', ajuda: 'Vazio = https://<subdomínio>. Pode ser a rota de saúde, ex.: https://erp.wideic.com/v1/saude' },
  { k: 'repositorio', r: 'Repositório GitHub', ajuda: 'dono/repositório (ex.: willopes2025/catalogo). Para outro branch: "... branch: nome"' },
  { k: 'servidor', r: 'Servidor' },
  { k: 'caminho_servidor', r: 'Pasta no servidor' },
  { k: 'stack', r: 'Tecnologias' },
  { k: 'monitorar', r: 'Conferir automaticamente', tipo: 'bool' },
  { k: 'observacoes', r: 'Observações', tipo: 'area' },
];

/** Bolinha "no ar / fora do ar". */
export function StatusNoAr({ m, mini }: { m?: L; mini?: boolean }) {
  if (!m || m.online === undefined) return mini ? null : <span className="text-[12.5px] text-suave">não conferido</span>;
  const c = m.online ? '#12804F' : '#D0121B';
  return (
    <span className="inline-flex items-center gap-1.5 text-[12.5px]" style={{ color: c }} title={m.erro ?? `HTTP ${m.codigo} · ${m.ms} ms`}>
      <span className="relative flex h-2 w-2">
        {m.online && <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-40" style={{ background: c }} />}
        <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: c }} />
      </span>
      {!mini && (m.online ? `No ar · ${m.ms} ms` : 'Fora do ar')}
    </span>
  );
}

function progresso(p: L) {
  const tot = Number(p.etapas_total ?? p.etapas?.length ?? 0) + Number(p.modulos_total ?? p.modulos?.length ?? 0);
  const feito = Number(p.etapas_feitas ?? p.etapas?.filter((e: L) => e.status === 'concluida').length ?? 0) + Number(p.modulos_prontos ?? p.modulos?.filter((m: L) => m.status === 'pronto').length ?? 0);
  return { tot, feito, pct: tot ? Math.round((feito / tot) * 100) : 0 };
}

export function Implantacoes() {
  const { id } = useParams();
  return id ? <Detalhe id={id} /> : <Lista />;
}

function Lista() {
  const [filtro, setFiltro] = useState<'abertas' | 'todas'>('abertas');
  const [novo, setNovo] = useState<L | null>(null);
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['r', 'projetos', filtro], queryFn: () => api<L[]>(`/r/projetos${filtro === 'abertas' ? '?status=planejamento,andamento,homologacao,treinamento,suporte,entregue' : ''}`), refetchInterval: 60_000 });
  return (
    <div>
      <Cabecalho
        titulo="Implantações"
        sub="Sistemas, CRMs e serviços em implantação: o que está no ar, o último commit e o que falta para finalizar."
        acoes={
          <>
            <BotaoAcao rotulo="Conferir todos agora" caminho="/projetos/conferir-todos" icone={<RefreshCw size={15} />} ok="Conferido." />
            <button className="btn-principal" onClick={() => setNovo({ tipo: 'sistema', status: 'planejamento', monitorar: true })}><Plus size={16} /> Nova implantação</button>
          </>
        }
      />
      <div className="mb-4 flex gap-2">
        {(['abertas', 'todas'] as const).map((f) => (
          <button key={f} className={`rounded-full border px-3.5 py-1.5 text-[13.5px] ${filtro === f ? 'border-tinta bg-tinta text-white' : 'border-linha bg-white'}`} onClick={() => setFiltro(f)}>{f === 'abertas' ? 'Em aberto' : 'Todas'}</button>
        ))}
      </div>
      {!q.data ? <Carregando /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {q.data.map((p) => {
            const g = progresso(p);
            const atrasado = p.prazo && p.prazo < new Date().toISOString().slice(0, 10) && !['entregue', 'suporte'].includes(p.status);
            return (
              <button key={p.id} onClick={() => nav(`/implantacoes/${p.id}`)} className="bloco flex flex-col p-4 text-left transition hover:border-tinta/30">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-display text-[17px] font-semibold">{p.nome}</div>
                    <EtiquetaCliente nome={p.cliente_nome} cor={p.cliente_cor} />
                  </div>
                  <Selo grupo="projeto" v={p.status} pequeno />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-apoio">
                  {p.subdominio && <span className="flex items-center gap-1"><Globe size={13} />{p.subdominio}</span>}
                  <StatusNoAr m={p.monitor} />
                </div>
                {p.github?.mensagem && (
                  <div className="mt-2 flex items-center gap-1.5 truncate text-[12.5px] text-apoio"><GitCommit size={13} className="shrink-0" /><span className="truncate">{p.github.mensagem}</span><span className="shrink-0 text-suave">· {quando(p.github.em)}</span></div>
                )}
                <div className="mt-auto pt-4">
                  <div className="mb-1 flex justify-between text-[12.5px]">
                    <span className="text-apoio">{p.etapa_atual ? `Agora: ${p.etapa_atual}` : 'Etapas concluídas'}</span>
                    <span className="valor font-semibold">{g.pct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-papel"><div className="h-2 rounded-full" style={{ width: `${g.pct}%`, background: cor('projeto', p.status) }} /></div>
                  <div className="mt-2 flex justify-between text-[12px] text-suave">
                    <span>{Number(p.modulos_total) ? `${p.modulos_prontos}/${p.modulos_total} entregas prontas` : 'sem lista de entregas'}{Number(p.tarefas_abertas) ? ` · ${p.tarefas_abertas} tarefa(s)` : ''}</span>
                    {p.prazo && <span className={atrasado ? 'font-semibold text-wide' : ''}>prazo {data(p.prazo)}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
      <EditarRegistro recurso="projetos" campos={CAMPOS_PROJETO} registro={novo} fechar={() => setNovo(null)} titulo="Nova implantação" aoSalvar={(r) => nav(`/implantacoes/${r.id}`)} />
    </div>
  );
}

const PROX: Record<string, string> = { pendente: 'andamento', andamento: 'pronto', pronto: 'pendente' };
const PROX_ETAPA: Record<string, string> = { pendente: 'andamento', andamento: 'concluida', concluida: 'pendente' };
function IconeStatus({ s }: { s: string }) {
  if (s === 'pronto' || s === 'concluida') return <CheckCircle2 size={19} className="text-ok" />;
  if (s === 'andamento') return <CircleDot size={19} className="text-[#2563EB]" />;
  return <Circle size={19} className="text-suave" />;
}

function Detalhe({ id }: { id: string }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [editar, setEditar] = useState<L | null>(null);
  const [novoModulo, setNovoModulo] = useState('');
  const [novaEtapa, setNovaEtapa] = useState('');
  const [novaInt, setNovaInt] = useState('');
  const [tarefa, setTarefa] = useState('');
  const q = useQuery({ queryKey: ['projeto', id], queryFn: () => api<L>(`/projetos/${id}/completo`) });
  const recarregar = () => qc.invalidateQueries({ queryKey: ['projeto', id] });
  const modulos = async (body: L) => {
    try {
      await api(`/projetos/${id}/modulos`, { body });
      recarregar();
    } catch (e) {
      avisar((e as Error).message, 'erro');
    }
  };
  const salvar = async (body: L) => {
    await api(`/r/projetos/${id}`, { method: 'PATCH', body });
    recarregar();
  };
  if (!q.data) return <Carregando />;
  const p = q.data;
  const g = progresso(p);
  const ints: L[] = p.integracoes ?? [];
  return (
    <div>
      <Link to="/implantacoes" className="mb-3 inline-flex items-center gap-1 text-[13.5px] text-apoio hover:text-tinta"><ArrowLeft size={15} /> Implantações</Link>
      <Cabecalho
        titulo={p.nome}
        sub={<span className="flex flex-wrap items-center gap-3"><Link to={`/clientes/${p.cliente_id}`}><EtiquetaCliente nome={p.cliente_nome} cor={p.cliente_cor} /></Link><Selo grupo="tipoProjeto" v={p.tipo} pequeno /><Selo grupo="projeto" v={p.status} /></span>}
        acoes={
          <>
            <select className="campo w-auto py-2" value={p.status} onChange={(e) => salvar({ status: e.target.value })}>
              {opcoes('projeto').map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
            </select>
            <button className="btn-leve" onClick={() => setEditar(p)}><Pencil size={15} /> Editar</button>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* status ao vivo */}
        <div className="bloco p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-[15px] font-semibold">No ar</h3>
            <BotaoAcao rotulo="Conferir" caminho={`/projetos/${id}/conferir`} classe="btn-fantasma px-2 py-1 text-[13px]" icone={<RefreshCw size={14} />} ok="Conferido." />
          </div>
          {p.endereco ? (
            <>
              <a href={p.endereco} target="_blank" rel="noreferrer" className="flex items-center gap-1 truncate text-[13.5px] text-[#2563EB] hover:underline">{p.endereco}<ExternalLink size={13} /></a>
              <div className="mt-2"><StatusNoAr m={p.monitor} /></div>
              {p.monitor?.versao && <div className="mt-1 text-[12.5px] text-apoio">Versão: {p.monitor.versao}</div>}
              {p.monitor?.erro && <div className="mt-1 text-[12.5px] text-wide">{p.monitor.erro}</div>}
              {p.monitor?.em && <div className="mt-1 text-[12px] text-suave">Conferido {quando(p.monitor.em)}{p.monitor.desde ? ` · nesse estado desde ${dataHora(p.monitor.desde)}` : ''}</div>}
            </>
          ) : <p className="text-[13.5px] text-suave">Preencha o subdomínio em Editar para o Hub conferir.</p>}
        </div>

        <div className="bloco p-4">
          <h3 className="mb-2 text-[15px] font-semibold">Código</h3>
          {p.repositorio ? <div className="text-[13.5px]">{p.repositorio}</div> : <p className="text-[13.5px] text-suave">Sem repositório.</p>}
          {p.github?.mensagem ? (
            <div className="mt-2 rounded-xl bg-papel p-3 text-[13px]">
              <div className="flex items-center gap-1.5 font-medium"><GitCommit size={14} />{p.github.mensagem}</div>
              <div className="mt-1 text-[12px] text-apoio">{p.github.sha} · {p.github.autor} · {dataHora(p.github.em)}{p.github.url && <> · <a className="underline" href={p.github.url} target="_blank" rel="noreferrer">abrir</a></>}</div>
            </div>
          ) : p.repositorio ? <p className="mt-2 text-[12.5px] text-suave">{p.github?.erro ?? 'Para ver o último commit, coloque um token do GitHub em Configurações › GitHub.'}</p> : null}
          <div className="mt-3 space-y-0.5 text-[12.5px] text-apoio">
            {p.servidor && <div>Servidor: {p.servidor}</div>}
            {p.caminho_servidor && <div>Pasta: <span className="valor">{p.caminho_servidor}</span></div>}
            {p.stack && <div>Tecnologias: {p.stack}</div>}
          </div>
        </div>

        <div className="bloco p-4">
          <h3 className="mb-2 text-[15px] font-semibold">Andamento</h3>
          <div className="flex items-end gap-2"><span className="valor text-[34px] font-semibold leading-none">{g.pct}%</span><span className="pb-1 text-[13px] text-apoio">{g.feito} de {g.tot} itens</span></div>
          <div className="mt-3 h-2.5 rounded-full bg-papel"><div className="h-2.5 rounded-full bg-wide" style={{ width: `${g.pct}%` }} /></div>
          <div className="mt-3 grid grid-cols-2 gap-1 text-[12.5px] text-apoio">
            <span>Início: {data(p.inicio) || '—'}</span>
            <span className={p.prazo && p.prazo < new Date().toISOString().slice(0, 10) && !['entregue', 'suporte'].includes(p.status) ? 'font-semibold text-wide' : ''}>Prazo: {data(p.prazo) || '—'}</span>
            <span>Entregue: {data(p.entregue_em) || '—'}</span>
            <span>Fim do suporte: {data(p.fim_suporte) || '—'}</span>
            <span>Horas: {horas(p.minutos)}</span>
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {/* entregas a finalizar */}
        <div className="bloco p-4">
          <h3 className="text-[15px] font-semibold">Para finalizar</h3>
          <p className="mb-3 text-[12.5px] text-apoio">Módulos e entregas do sistema. Clique no círculo para passar de pendente → fazendo → pronto.</p>
          <div className="space-y-1">
            {(p.modulos ?? []).map((m: L) => (
              <div key={m.id} className="group flex items-start gap-2.5 rounded-lg px-1 py-1.5 hover:bg-papel">
                <button onClick={() => modulos({ acao: 'status', modulo_id: m.id, status: PROX[m.status] })} title="Mudar status"><IconeStatus s={m.status} /></button>
                <div className="min-w-0 flex-1">
                  <div className={`text-[14px] ${m.status === 'pronto' ? 'text-apoio line-through' : ''}`}>{m.nome}</div>
                  {m.obs && <div className="text-[12.5px] text-apoio">{m.obs}</div>}
                </div>
                {m.pronto_em && <span className="text-[11.5px] text-suave">{data(m.pronto_em)}</span>}
                <button className="opacity-0 group-hover:opacity-100" title="Observação" onClick={() => { const o = prompt('Observação', m.obs ?? ''); if (o !== null) modulos({ acao: 'status', modulo_id: m.id, obs: o }); }}><Pencil size={14} className="text-suave" /></button>
                <button className="opacity-0 group-hover:opacity-100" title="Remover" onClick={() => confirm('Remover este item?') && modulos({ acao: 'remover', modulo_id: m.id })}><Trash2 size={14} className="text-suave" /></button>
              </div>
            ))}
          </div>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); const nomes = novoModulo.split('\n').map((x) => x.trim()).filter(Boolean); if (nomes.length) modulos({ acao: 'varios', nomes }); setNovoModulo(''); }}>
            <input className="campo py-2" placeholder="Nova entrega (ex.: Emissão de NF-e)" value={novoModulo} onChange={(e) => setNovoModulo(e.target.value)} />
            <button className="btn-leve"><Plus size={15} /></button>
          </form>
        </div>

        {/* etapas */}
        <div className="bloco p-4">
          <h3 className="text-[15px] font-semibold">Etapas da implantação</h3>
          <p className="mb-3 text-[12.5px] text-apoio">Do onboarding ao treinamento. O cliente vê este andamento no portal.</p>
          <div className="space-y-1">
            {p.etapas.map((e: L) => (
              <div key={e.id} className="group flex items-center gap-2.5 rounded-lg px-1 py-1.5 hover:bg-papel">
                <button onClick={async () => { await api(`/r/projeto_etapas/${e.id}`, { method: 'PATCH', body: { status: PROX_ETAPA[e.status], concluida_em: PROX_ETAPA[e.status] === 'concluida' ? new Date().toISOString().slice(0, 10) : null } }); recarregar(); }}><IconeStatus s={e.status} /></button>
                <span className={`flex-1 text-[14px] ${e.status === 'concluida' ? 'text-apoio line-through' : ''}`}>{e.nome}</span>
                <input type="date" className="rounded-lg border border-transparent bg-transparent px-1 text-[12px] text-apoio hover:border-linha" value={e.prazo ?? ''} onChange={async (ev) => { await api(`/r/projeto_etapas/${e.id}`, { method: 'PATCH', body: { prazo: ev.target.value || null } }); recarregar(); }} title="Prazo da etapa" />
                <button className="opacity-0 group-hover:opacity-100" onClick={async () => { if (confirm('Remover etapa?')) { await api(`/r/projeto_etapas/${e.id}`, { method: 'DELETE' }); recarregar(); } }}><Trash2 size={14} className="text-suave" /></button>
              </div>
            ))}
          </div>
          <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!novaEtapa.trim()) return; await api('/r/projeto_etapas', { body: { projeto_id: id, nome: novaEtapa.trim(), ordem: p.etapas.length + 1 } }); setNovaEtapa(''); recarregar(); }}>
            <input className="campo py-2" placeholder="Nova etapa" value={novaEtapa} onChange={(e) => setNovaEtapa(e.target.value)} />
            <button className="btn-leve"><Plus size={15} /></button>
          </form>
        </div>

        {/* integrações */}
        <div className="bloco p-4">
          <h3 className="mb-3 text-[15px] font-semibold">Integrações</h3>
          {!ints.length && <p className="text-[13px] text-suave">Nenhuma integração listada.</p>}
          <div className="space-y-1.5">
            {ints.map((i, n) => (
              <div key={n} className="flex items-center gap-2">
                <span className="flex-1 text-[14px]">{i.nome}</span>
                <select className="rounded-lg border border-linha bg-white px-2 py-1 text-[12.5px]" value={i.status} style={{ color: cor('integracao', i.status) }} onChange={(e) => salvar({ integracoes: ints.map((x, k) => (k === n ? { ...x, status: e.target.value } : x)) })}>
                  {opcoes('integracao').map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
                </select>
                <button onClick={() => salvar({ integracoes: ints.filter((_, k) => k !== n) })}><Trash2 size={14} className="text-suave" /></button>
              </div>
            ))}
          </div>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!novaInt.trim()) return; salvar({ integracoes: [...ints, { nome: novaInt.trim(), status: 'pendente' }] }); setNovaInt(''); }}>
            <input className="campo py-2" placeholder="Ex.: Asaas, Evolution API, Focus NFe" value={novaInt} onChange={(e) => setNovaInt(e.target.value)} />
            <button className="btn-leve"><Plus size={15} /></button>
          </form>
        </div>

        {/* tarefas e chamados */}
        <div className="bloco p-4">
          <h3 className="mb-3 text-[15px] font-semibold">Tarefas e chamados</h3>
          {p.tarefas.map((t: L) => (
            <label key={t.id} className="flex items-center gap-2.5 py-1 text-[14px]">
              <input type="checkbox" className="h-4 w-4 accent-wide" checked={t.status === 'feita'} onChange={async (e) => { await api(`/r/tarefas/${t.id}`, { method: 'PATCH', body: { status: e.target.checked ? 'feita' : 'aberta' } }); recarregar(); }} />
              <span className={t.status === 'feita' ? 'text-apoio line-through' : ''}>{t.titulo}</span>
              {t.prazo && <span className="ml-auto text-[12px] text-suave">{dataHora(t.prazo)}</span>}
            </label>
          ))}
          <form className="mt-2 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!tarefa.trim()) return; await api('/r/tarefas', { body: { projeto_id: id, cliente_id: p.cliente_id, titulo: tarefa.trim() } }); setTarefa(''); recarregar(); }}>
            <input className="campo py-2" placeholder="Nova tarefa" value={tarefa} onChange={(e) => setTarefa(e.target.value)} />
            <button className="btn-leve"><Plus size={15} /></button>
          </form>
          {p.chamados.length > 0 && <div className="mt-4 border-t border-linha pt-3">
            {p.chamados.map((c: L) => (
              <Link key={c.id} to={`/suporte/${c.id}`} className="flex items-center gap-2 py-1 text-[13.5px] hover:underline">
                <span className="valor text-suave">#{c.numero}</span><span className="flex-1 truncate">{c.titulo}</span><Selo grupo="chamado" v={c.status} pequeno />
              </Link>
            ))}
          </div>}
        </div>
      </div>
      {p.observacoes && <div className="bloco mt-4 whitespace-pre-wrap p-4 text-[14px] text-apoio">{p.observacoes}</div>}
      <EditarRegistro recurso="projetos" campos={CAMPOS_PROJETO} registro={editar} fechar={() => setEditar(null)} titulo="Editar implantação" aoSalvar={recarregar} />
    </div>
  );
}
