import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Lock, MessageCircle, Plus, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Cabecalho, Carregando, Copiar, EtiquetaCliente, Selo, useClientes } from '../componentes/base';
import { Modal, useAviso } from '../componentes/ui';
import { dataHora, horas, linkPortal, quando } from '../formato';
import { opcoes } from '../rotulos';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

/** Liga/desliga a IA que lê o WhatsApp e cria tópicos. */
function IaWhatsapp() {
  const qc = useQueryClient();
  const cfg = useQuery({ queryKey: ['config'], queryFn: () => api<L>('/config') });
  const ligada = !cfg.data?.triagem?.desligada;
  const semIa = cfg.data && !cfg.data.anthropic?.chave && !(cfg.data.transcricao?.chave && cfg.data.transcricao?.provedor !== 'elevenlabs');
  return (
    <button
      title={semIa ? 'Falta uma chave de IA (Configurações › IA ou Transcrição com OpenAI)' : 'A IA lê as mensagens que chegam no WhatsApp e cria tópicos aqui'}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] ${semIa ? 'border-alerta/40 bg-alerta-claro text-alerta' : ligada ? 'border-ok/30 bg-ok-claro text-ok' : 'border-linha bg-white text-apoio'}`}
      onClick={async () => { await api('/config/triagem', { body: { desligada: ligada } }); qc.invalidateQueries({ queryKey: ['config'] }); }}
    >
      <Sparkles size={14} /> {semIa ? 'IA sem chave' : ligada ? 'IA lendo o WhatsApp' : 'IA desligada'}
    </button>
  );
}

export function Suporte() {
  const { id } = useParams();
  return id ? <Chamado id={id} /> : <Lista />;
}

function Lista() {
  const nav = useNavigate();
  const [busca] = useSearchParams();
  const [filtro, setFiltro] = useState('aberto,andamento,aguardando_cliente');
  const [novo, setNovo] = useState<L | null>(null);
  useEffect(() => { if (busca.get('novo')) setNovo({ cliente_id: busca.get('novo') }); }, [busca]);
  const q = useQuery({ queryKey: ['r', 'chamados', filtro], queryFn: () => api<L[]>(`/r/chamados${filtro ? `?status=${filtro}` : ''}`), refetchInterval: 30_000 });
  return (
    <div>
      <Cabecalho titulo="Suporte" sub="Tópicos que chegam pelo WhatsApp (a IA lê as conversas e cria sozinha), portal, e-mail ou que você abre. A IA classifica a prioridade e o prazo de resposta é controlado." acoes={<><IaWhatsapp /><button className="btn-principal" onClick={() => setNovo({})}><Plus size={16} /> Abrir chamado</button></>} />
      <div className="mb-3 flex flex-wrap gap-2">
        {[['aberto,andamento,aguardando_cliente', 'Em aberto'], ['aberto', 'Sem resposta'], ['resolvido,fechado', 'Resolvidos'], ['', 'Todos']].map(([v, t]) => (
          <button key={t} className={`rounded-full border px-3.5 py-1.5 text-[13.5px] ${filtro === v ? 'border-tinta bg-tinta text-white' : 'border-linha bg-white'}`} onClick={() => setFiltro(v)}>{t}</button>
        ))}
      </div>
      <div className="bloco divide-y divide-linha">
        {!q.data ? <Carregando /> : !q.data.length ? <div className="p-10 text-center text-apoio">Nenhum chamado aqui.</div> : q.data.map((c) => {
          const estourado = !c.primeira_resposta_em && c.prazo_resposta && new Date(c.prazo_resposta) < new Date() && c.status === 'aberto';
          return (
            <button key={c.id} onClick={() => nav(`/suporte/${c.id}`)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-papel">
              <span className="valor w-10 text-[13px] text-suave">#{c.numero}</span>
              <div className="min-w-[220px] flex-1">
                <div className="flex items-center gap-1.5 font-medium">{c.titulo}{c.criado_pela_ia && <span title="Criado pela IA a partir do WhatsApp" className="inline-flex items-center gap-0.5 rounded-full bg-papel px-1.5 py-0.5 text-[11px] font-medium text-apoio"><Sparkles size={11} /> IA</span>}</div>
                <div className="flex items-center gap-2 text-[12.5px] text-apoio"><EtiquetaCliente nome={c.cliente_nome ?? 'sem cliente'} cor={c.cliente_cor} /> · {c.solicitante ?? ''} · {quando(c.criado_em)}</div>
              </div>
              <Selo grupo="categoria" v={c.categoria} pequeno />
              <Selo grupo="prioridade" v={c.prioridade} pequeno />
              <Selo grupo="chamado" v={c.status} pequeno />
              {estourado ? <span className="text-[12px] font-semibold text-wide">prazo estourado</span> : c.status === 'aberto' && c.prazo_resposta ? <span className="text-[12px] text-suave">responder até {dataHora(c.prazo_resposta)}</span> : null}
            </button>
          );
        })}
      </div>
      <NovoChamado inicial={novo} fechar={() => setNovo(null)} />
    </div>
  );
}

function NovoChamado({ inicial, fechar }: { inicial: L | null; fechar: () => void }) {
  const clientes = useClientes();
  const nav = useNavigate();
  const avisar = useAviso();
  const [d, setD] = useState<L>({});
  useEffect(() => setD(inicial ?? {}), [inicial]);
  return (
    <Modal titulo="Abrir chamado" aberto={!!inicial} fechar={fechar}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        try {
          const r = await api<L>('/chamados/abrir', { body: { ...d, origem: 'manual', cliente_id: d.cliente_id || null } });
          fechar();
          nav(`/suporte/${r.id}`);
        } catch (err) { avisar((err as Error).message, 'erro'); }
      }}>
        <label className="block"><span className="rotulo">Cliente</span><select className="campo" value={d.cliente_id ?? ''} onChange={(e) => setD({ ...d, cliente_id: e.target.value })}><option value="">—</option>{(clientes.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label className="block"><span className="rotulo">O que aconteceu</span><textarea className="campo min-h-[120px]" required value={d.descricao ?? ''} onChange={(e) => setD({ ...d, descricao: e.target.value })} /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="rotulo">Título (vazio = IA resume)</span><input className="campo" value={d.titulo ?? ''} onChange={(e) => setD({ ...d, titulo: e.target.value })} /></label>
          <label className="block"><span className="rotulo">Prioridade (vazio = IA decide)</span><select className="campo" value={d.prioridade ?? ''} onChange={(e) => setD({ ...d, prioridade: e.target.value || undefined })}><option value="">—</option>{opcoes('prioridade').map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select></label>
          <label className="block"><span className="rotulo">Quem pediu</span><input className="campo" value={d.solicitante ?? ''} onChange={(e) => setD({ ...d, solicitante: e.target.value })} /></label>
          <label className="block"><span className="rotulo">Contato</span><input className="campo" value={d.contato ?? ''} onChange={(e) => setD({ ...d, contato: e.target.value })} /></label>
        </div>
        <div className="flex justify-end"><button className="btn-principal">Abrir</button></div>
      </form>
    </Modal>
  );
}

function Chamado({ id }: { id: string }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const clientes = useClientes();
  const q = useQuery({ queryKey: ['chamado', id], queryFn: () => api<L>(`/chamados/${id}/completo`), refetchInterval: 20_000 });
  const [texto, setTexto] = useState('');
  const [interna, setInterna] = useState(false);
  const [status, setStatus] = useState('');
  const [min, setMin] = useState('');
  const [fat, setFat] = useState(false);
  const [enviando, setEnviando] = useState(false);
  if (!q.data) return <Carregando />;
  const c = q.data;
  const mudar = async (body: L) => { await api(`/r/chamados/${id}`, { method: 'PATCH', body }); qc.invalidateQueries(); };
  return (
    <div>
      <Link to="/suporte" className="mb-3 inline-flex items-center gap-1 text-[13.5px] text-apoio hover:text-tinta"><ArrowLeft size={15} /> Suporte</Link>
      <Cabecalho titulo={`#${c.numero} ${c.titulo}`} sub={<span className="flex flex-wrap items-center gap-2"><EtiquetaCliente nome={c.cliente_nome ?? 'sem cliente'} cor={c.cliente_cor} /><Selo grupo="origemChamado" v={c.origem} pequeno /><Selo grupo="chamado" v={c.status} /></span>} acoes={<Copiar texto={linkPortal(`/portal/chamado/${c.token}`)} rotulo="Link para o cliente" />} />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="bloco flex flex-col">
          <div className="flex-1 space-y-3 p-4">
            {c.mensagens.map((m: L) => (
              <div key={m.id} className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[14px] ${m.interna ? 'mx-auto border border-dashed border-alerta/40 bg-alerta-claro' : m.autor === 'wide' ? 'ml-auto bg-tinta text-white' : 'bg-papel'}`}>
                <div className="mb-0.5 flex items-center gap-1 text-[11.5px] opacity-70">{m.interna && <Lock size={11} />}{m.nome ?? (m.autor === 'wide' ? 'Wide' : 'Cliente')} · {dataHora(m.em)}</div>
                <div className="whitespace-pre-wrap">{m.texto}</div>
              </div>
            ))}
          </div>
          <form className="border-t border-linha p-4" onSubmit={async (e) => {
            e.preventDefault();
            if (!texto.trim()) return;
            setEnviando(true);
            try {
              const r = await api<L>(`/chamados/${id}/responder`, { body: { texto, interna, status: status || undefined, minutos: min ? Number(min) : undefined, faturavel: fat } });
              setTexto(''); setMin(''); setStatus('');
              qc.invalidateQueries();
              avisar(interna ? 'Nota salva.' : r.envio?.enviados ? 'Resposta enviada ao cliente.' : 'Resposta salva (cliente não foi avisado: confira contatos/WhatsApp/e-mail).', r.envio && !r.envio.enviados && !interna ? 'erro' : 'ok');
            } catch (err) { avisar((err as Error).message, 'erro'); } finally { setEnviando(false); }
          }}>
            <textarea className="campo min-h-[90px]" placeholder={interna ? 'Nota interna (o cliente não vê)…' : 'Responder ao cliente (vai por e-mail/WhatsApp)…'} value={texto} onChange={(e) => setTexto(e.target.value)} />
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[13px]">
              <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-wide" checked={interna} onChange={(e) => setInterna(e.target.checked)} /> Nota interna</label>
              <select className="rounded-lg border border-linha px-2 py-1" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">status automático</option>{opcoes('chamado').map((o) => <option key={o.v} value={o.v}>→ {o.t}</option>)}</select>
              <input className="w-24 rounded-lg border border-linha px-2 py-1" type="number" min={1} placeholder="minutos" value={min} onChange={(e) => setMin(e.target.value)} />
              {min && <label className="flex items-center gap-1.5"><input type="checkbox" className="accent-wide" checked={fat} onChange={(e) => setFat(e.target.checked)} /> cobrar</label>}
              <button className="btn-principal ml-auto" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar'}</button>
            </div>
          </form>
        </div>
        <div className="space-y-4">
          <div className="bloco space-y-3 p-4 text-[14px]">
            <label className="block"><span className="rotulo">Cliente</span><select className="campo py-2" value={c.cliente_id ?? ''} onChange={(e) => mudar({ cliente_id: e.target.value || null })}><option value="">—</option>{(clientes.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
            <label className="block"><span className="rotulo">Prioridade</span><select className="campo py-2" value={c.prioridade} onChange={(e) => mudar({ prioridade: e.target.value })}>{opcoes('prioridade').map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select></label>
            <label className="block"><span className="rotulo">Categoria</span><select className="campo py-2" value={c.categoria} onChange={(e) => mudar({ categoria: e.target.value })}>{opcoes('categoria').map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select></label>
            <label className="block"><span className="rotulo">Status</span><select className="campo py-2" value={c.status} onChange={(e) => mudar({ status: e.target.value })}>{opcoes('chamado').map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select></label>
            <div className="text-[12.5px] text-apoio">
              <div>Aberto: {dataHora(c.criado_em)}</div>
              <div>Responder até: {dataHora(c.prazo_resposta)}</div>
              <div>1ª resposta: {c.primeira_resposta_em ? dataHora(c.primeira_resposta_em) : '—'}</div>
              {c.solicitante && <div>Quem pediu: {c.solicitante} {c.contato}</div>}
              {c.wa_conversa_id && <Link to={`/whatsapp/${c.wa_conversa_id}`} className="mt-1 inline-flex items-center gap-1 font-medium text-tinta hover:underline"><MessageCircle size={13} /> Ver a conversa no WhatsApp</Link>}
              <div>Tempo gasto: {horas(c.horas.reduce((a: number, h: L) => a + h.minutos, 0))}</div>
            </div>
          </div>
          <div className="bloco p-4">
            <div className="rotulo">Tarefas do chamado</div>
            {c.tarefas.map((t: L) => <label key={t.id} className="flex items-center gap-2 py-0.5 text-[14px]"><input type="checkbox" className="accent-wide" checked={t.status === 'feita'} onChange={async (e) => { await api(`/r/tarefas/${t.id}`, { method: 'PATCH', body: { status: e.target.checked ? 'feita' : 'aberta' } }); qc.invalidateQueries(); }} />{t.titulo}</label>)}
            <button className="btn-fantasma mt-1 px-0" onClick={async () => { const t = prompt('Nova tarefa'); if (t) { await api(`/chamados/${id}/tarefa`, { body: { titulo: t } }); qc.invalidateQueries(); } }}><Plus size={14} /> Tarefa</button>
          </div>
        </div>
      </div>
    </div>
  );
}
