import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Check, CheckCheck, FileText, LifeBuoy, Paperclip, Pin, Plus, QrCode, Reply, Search, Send, UserPlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, lerArquivo } from '../api';
import { BotaoAcao, Selo, useClientes } from '../componentes/base';
import { Avatar, Modal, useAviso } from '../componentes/ui';
import { hora, quando, reais, telefone } from '../formato';
import { opcoes } from '../rotulos';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

export function Whatsapp() {
  const { id } = useParams();
  const nav = useNavigate();
  const [filtro, setFiltro] = useState('');
  const [busca, setBusca] = useState('');
  const [nova, setNova] = useState(false);
  const num = useQuery({ queryKey: ['wa', 'numero'], queryFn: () => api<L>('/wa/numero'), refetchInterval: (q) => (q.state.data?.estado === 'open' ? 60_000 : 4_000) });
  const lista = useQuery({ queryKey: ['wa', 'conversas', filtro, busca], queryFn: () => api<L[]>(`/wa/conversas?filtro=${filtro}&busca=${encodeURIComponent(busca)}`), refetchInterval: 5_000 });
  if (num.data && num.data.estado !== 'open') return <Conectar n={num.data} />;
  return (
    <div className="-mx-4 -my-6 flex h-[calc(100vh-61px)] lg:-mx-8">
      <aside className="flex w-[320px] shrink-0 flex-col border-r border-linha bg-white max-md:hidden">
        <div className="space-y-2 border-b border-linha p-3">
          <div className="flex items-center gap-2">
            <h1 className="flex-1 text-[19px] font-semibold">WhatsApp</h1>
            <span className="text-[12px] text-ok">● {telefone(num.data?.telefone)}</span>
            <button className="btn-principal px-2.5 py-1.5" title="Nova conversa" onClick={() => setNova(true)}><Plus size={16} /></button>
          </div>
          <div className="relative"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-suave" /><input className="campo py-1.5 pl-8 text-[13.5px]" placeholder="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          <div className="flex gap-1 text-[12.5px]">
            {[['', 'Todas'], ['nao_lidas', 'Não lidas'], ['leads', 'Leads'], ['clientes', 'Clientes'], ['arquivadas', 'Arquivo']].map(([v, t]) => (
              <button key={v} className={`rounded-full px-2.5 py-1 ${filtro === v ? 'bg-tinta text-white' : 'bg-papel text-apoio'}`} onClick={() => setFiltro(v)}>{t}</button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto rolagem">
          {(lista.data ?? []).map((c) => (
            <button key={c.id} onClick={() => nav(`/whatsapp/${c.id}`)} className={`flex w-full gap-2.5 border-b border-linha/60 px-3 py-2.5 text-left ${id === c.id ? 'bg-papel' : 'hover:bg-papel/60'}`}>
              <Avatar nome={c.nome ?? c.telefone} cor={c.cliente_cor ?? (c.lead_id ? '#A6600A' : '#62626B')} tamanho={38} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="flex-1 truncate text-[14px] font-medium">{c.nome ?? telefone(c.telefone)}</span>
                  {c.fixada && <Pin size={12} className="text-suave" />}
                  <span className="text-[11px] text-suave">{quando(c.ultima_em)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="flex-1 truncate text-[12.5px] text-apoio">{c.ultima_previa}</span>
                  {c.nao_lidas > 0 && <span className="rounded-full bg-ok px-1.5 text-[11px] font-semibold text-white">{c.nao_lidas}</span>}
                </div>
                <div className="mt-0.5 text-[11.5px]">{c.cliente_nome ? <span style={{ color: c.cliente_cor }}>● {c.cliente_nome}</span> : c.lead_id ? <span className="text-alerta">● lead · {opcoes('lead').find((o) => o.v === c.lead_etapa)?.t}</span> : <span className="text-suave">sem vínculo</span>}</div>
              </div>
            </button>
          ))}
          {lista.data && !lista.data.length && <div className="p-6 text-center text-[13px] text-apoio">Nenhuma conversa aqui.</div>}
        </div>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col bg-[#F3F1EC]">{id ? <Conversa id={id} /> : <div className="m-auto text-apoio">Escolha uma conversa.</div>}</section>
      <NovaConversa aberto={nova} fechar={() => setNova(false)} />
    </div>
  );
}

function Conectar({ n }: { n: L }) {
  const qc = useQueryClient();
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-1 text-[28px] font-semibold">WhatsApp da Wide</h1>
      <p className="mb-5 text-apoio">Conecte o número da Wide por QR code. As conversas viram o CRM: quem já é cliente cai no cliente, quem é novo vira lead no Comercial.</p>
      <div className="bloco grid place-items-center p-6 text-center">
        {!n.instalado ? <p className="text-apoio">O servidor de QR code ainda não está instalado nesta VPS.</p> : n.qr ? (
          <>
            <img src={n.qr} alt="QR code" className="h-64 w-64" />
            <p className="mt-3 text-[14px]">No celular: WhatsApp › Aparelhos conectados › Conectar um aparelho.</p>
            <p className="mt-1 text-[12.5px] text-suave">A tela atualiza sozinha quando conectar.</p>
          </>
        ) : (
          <>
            <QrCode size={48} className="mb-3 text-suave" />
            {n.erro && <p className="mb-3 text-[13px] text-wide">{n.erro}</p>}
            <BotaoAcao rotulo="Gerar QR code" classe="btn-principal" caminho="/wa/numero/conectar" aoTerminar={() => qc.invalidateQueries({ queryKey: ['wa'] })} ok="Leia o QR code com o celular." />
          </>
        )}
      </div>
    </div>
  );
}

function Conversa({ id }: { id: string }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const q = useQuery({ queryKey: ['wa', 'conversa', id], queryFn: () => api<L>(`/wa/conversas/${id}`), refetchInterval: 4_000 });
  const [texto, setTexto] = useState('');
  const [arquivo, setArquivo] = useState<{ nome: string; base64: string; tipo: string } | null>(null);
  const [citar, setCitar] = useState<L | null>(null);
  const [enviando, setEnviando] = useState(false);
  const fimRef = useRef<HTMLDivElement>(null);
  const qtd = q.data?.mensagens?.length ?? 0;
  useEffect(() => fimRef.current?.scrollIntoView(), [qtd, id]);
  if (!q.data) return <div className="m-auto text-apoio">Carregando…</div>;
  const c = q.data;
  const mandar = async () => {
    if (!texto.trim() && !arquivo) return;
    setEnviando(true);
    try {
      await api(`/wa/conversas/${id}/enviar`, { body: { texto: texto || undefined, arquivo: arquivo ?? undefined, citar: citar ? { idExterno: citar.id_externo, minha: citar.minha, texto: citar.texto } : undefined } });
      setTexto(''); setArquivo(null); setCitar(null);
      qc.invalidateQueries({ queryKey: ['wa'] });
    } catch (e) { avisar((e as Error).message, 'erro'); } finally { setEnviando(false); }
  };
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-linha bg-white px-4 py-2.5">
          <Avatar nome={c.nome ?? c.telefone} cor={c.cliente_cor ?? '#62626B'} tamanho={36} />
          <div className="min-w-0 flex-1"><div className="truncate font-medium">{c.nome ?? telefone(c.telefone)}</div><div className="text-[12px] text-apoio">{telefone(c.telefone)}</div></div>
          <button className="btn-fantasma px-2" title={c.fixada ? 'Desafixar' : 'Fixar'} onClick={async () => { await api(`/wa/conversas/${id}/arquivar`, { body: { fixada: !c.fixada } }); qc.invalidateQueries({ queryKey: ['wa'] }); }}><Pin size={16} /></button>
          <button className="btn-fantasma px-2" title={c.arquivada ? 'Desarquivar' : 'Arquivar'} onClick={async () => { await api(`/wa/conversas/${id}/arquivar`, { body: { arquivada: !c.arquivada } }); qc.invalidateQueries({ queryKey: ['wa'] }); }}><Archive size={16} /></button>
        </header>
        <div className="flex-1 space-y-1.5 overflow-y-auto px-4 py-3 rolagem">
          {c.mensagens.map((m: L) => (
            <div key={m.id} className={`group flex ${m.minha ? 'justify-end' : 'justify-start'}`}>
              <div className={`relative max-w-[72%] rounded-xl px-3 py-1.5 text-[14px] shadow-sm ${m.minha ? 'bg-[#DCF8C6]' : 'bg-white'} ${m.apagada ? 'italic opacity-60' : ''}`}>
                {m.cita_id_externo && <div className="mb-1 rounded border-l-2 border-ok bg-black/5 px-2 py-0.5 text-[12px] text-apoio">{c.mensagens.find((x: L) => x.id_externo === m.cita_id_externo)?.texto ?? 'mensagem citada'}</div>}
                {m.url && m.tipo === 'imagem' && <a href={m.url} target="_blank" rel="noreferrer"><img src={m.url} className="mb-1 max-h-72 rounded-lg" alt="" /></a>}
                {m.url && m.tipo === 'video' && <video src={m.url} controls className="mb-1 max-h-72 rounded-lg" />}
                {m.url && m.tipo === 'audio' && <audio src={m.url} controls className="mb-1 w-64" />}
                {m.url && m.tipo === 'documento' && <a href={m.url} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-1.5 underline"><FileText size={15} />{m.midia_nome ?? 'documento'}</a>}
                {!m.url && m.tipo !== 'texto' && <div className="text-[12px] text-suave">[{m.tipo}]</div>}
                {m.apagada ? <span>mensagem apagada</span> : m.texto && <span className="whitespace-pre-wrap break-words">{m.texto}</span>}
                <span className="ml-2 inline-flex items-center gap-0.5 align-bottom text-[10.5px] text-suave">
                  {m.minha && m.autor && m.autor !== 'celular' && <span className="mr-1">{m.autor}</span>}
                  {hora(m.quando)}
                  {m.minha && (m.status === 'lida' ? <CheckCheck size={13} className="text-[#34B7F1]" /> : m.status === 'entregue' ? <CheckCheck size={13} /> : m.status === 'falhou' ? <X size={13} className="text-wide" /> : <Check size={13} />)}
                </span>
                {(m.reacoes ?? []).length > 0 && <span className="absolute -bottom-2.5 right-2 rounded-full bg-white px-1 text-[12px] shadow">{m.reacoes.map((r: L) => r.emoji).join('')}</span>}
                <button className="absolute -top-2 right-1 hidden rounded-full bg-white p-0.5 shadow group-hover:block" title="Responder citando" onClick={() => setCitar(m)}><Reply size={12} /></button>
              </div>
            </div>
          ))}
          <div ref={fimRef} />
        </div>
        <footer className="border-t border-linha bg-white p-3">
          {citar && <div className="mb-2 flex items-center gap-2 rounded-lg bg-papel px-3 py-1.5 text-[12.5px]"><Reply size={13} /><span className="flex-1 truncate">{citar.texto ?? `[${citar.tipo}]`}</span><button onClick={() => setCitar(null)}><X size={13} /></button></div>}
          {arquivo && <div className="mb-2 flex items-center gap-2 rounded-lg bg-papel px-3 py-1.5 text-[12.5px]"><Paperclip size={13} /><span className="flex-1 truncate">{arquivo.nome}</span><button onClick={() => setArquivo(null)}><X size={13} /></button></div>}
          <div className="flex items-end gap-2">
            <label className="btn-fantasma cursor-pointer px-2" title="Anexar"><Paperclip size={18} /><input type="file" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setArquivo(await lerArquivo(f)); e.target.value = ''; }} /></label>
            <textarea className="campo max-h-40 min-h-[42px] flex-1 resize-none py-2.5" rows={1} placeholder={arquivo ? 'Legenda (opcional)' : 'Mensagem'} value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); mandar(); } }} />
            <button className="btn-principal px-3 py-2.5" disabled={enviando} onClick={mandar}><Send size={16} /></button>
          </div>
        </footer>
      </div>
      <Lateral c={c} />
    </div>
  );
}

function Lateral({ c }: { c: L }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const clientes = useClientes();
  const atualizarLead = async (body: L) => { await api(`/r/leads/${c.lead_id}`, { method: 'PATCH', body }); qc.invalidateQueries({ queryKey: ['wa'] }); };
  return (
    <aside className="w-[300px] shrink-0 space-y-4 overflow-y-auto border-l border-linha bg-white p-4 text-[14px] max-xl:hidden">
      {c.cliente_id ? (
        <div>
          <div className="rotulo">Cliente</div>
          <Link to={`/clientes/${c.cliente_id}`} className="font-semibold hover:underline" style={{ color: c.cliente_cor }}>{c.cliente_nome}</Link>
          {c.contato_nome && <div className="text-apoio">{c.contato_nome}</div>}
          <div className="mt-3 rotulo">Chamados abertos</div>
          {c.chamados.length ? c.chamados.map((h: L) => <Link key={h.id} to={`/suporte/${h.id}`} className="flex items-center gap-2 py-0.5 hover:underline"><span className="text-suave">#{h.numero}</span><span className="flex-1 truncate">{h.titulo}</span><Selo grupo="chamado" v={h.status} pequeno /></Link>) : <div className="text-[13px] text-suave">Nenhum.</div>}
          <BotaoAcao rotulo="Abrir chamado com esta conversa" classe="btn-leve mt-2 w-full" icone={<LifeBuoy size={14} />} caminho={`/wa/conversas/${c.id}/chamado`} aoTerminar={(r) => nav(`/suporte/${r.id}`)} ok="Chamado aberto." />
        </div>
      ) : c.lead_id ? (
        <div className="space-y-3">
          <div><div className="rotulo">Lead</div><div className="font-semibold">{c.lead_empresa || c.lead_nome}</div></div>
          <label className="block"><span className="rotulo">Etapa</span><select className="campo py-2" value={c.lead_etapa} onChange={(e) => atualizarLead({ etapa: e.target.value })}>{opcoes('lead').map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select></label>
          <label className="block"><span className="rotulo">Empresa</span><input className="campo py-2" defaultValue={c.lead_empresa ?? ''} onBlur={(e) => e.target.value !== (c.lead_empresa ?? '') && atualizarLead({ empresa: e.target.value })} /></label>
          <label className="block"><span className="rotulo">Interesse</span><textarea className="campo py-2" defaultValue={c.interesse ?? ''} onBlur={(e) => e.target.value !== (c.interesse ?? '') && atualizarLead({ interesse: e.target.value })} /></label>
          <label className="block"><span className="rotulo">Próxima ação</span><input className="campo py-2" defaultValue={c.proxima_acao ?? ''} onBlur={(e) => e.target.value !== (c.proxima_acao ?? '') && atualizarLead({ proxima_acao: e.target.value })} /></label>
          <label className="block"><span className="rotulo">Quando</span><input type="date" className="campo py-2" defaultValue={c.proxima_acao_em ?? ''} onChange={(e) => atualizarLead({ proxima_acao_em: e.target.value || null })} /></label>
          {c.valor_estimado_centavos ? <div className="text-apoio">Valor estimado: {reais(c.valor_estimado_centavos)}</div> : null}
          <div className="flex gap-2">
            <Link to="/comercial" className="btn-leve flex-1">Funil</Link>
            <BotaoAcao rotulo="Virar cliente" classe="btn-principal flex-1" caminho={`/leads/${c.lead_id}/converter`} confirmar="Fechou? Criar o cliente com os dados deste lead?" aoTerminar={async (r) => { await api(`/wa/conversas/${c.id}/ligar`, { body: { cliente_id: r.cliente_id } }); qc.invalidateQueries({ queryKey: ['wa'] }); }} ok="Cliente criado." />
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="rotulo">Sem vínculo</div>
          <BotaoAcao rotulo="Criar lead" classe="btn-leve w-full" icone={<UserPlus size={14} />} caminho={`/wa/conversas/${c.id}/lead`} ok="Lead criado." />
        </div>
      )}
      <div className="border-t border-linha pt-3">
        <div className="rotulo">Ligar a um cliente</div>
        <select className="campo py-2" value={c.cliente_id ?? ''} onChange={async (e) => { await api(`/wa/conversas/${c.id}/ligar`, { body: { cliente_id: e.target.value || null } }); qc.invalidateQueries({ queryKey: ['wa'] }); }}>
          <option value="">—</option>
          {(clientes.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </select>
      </div>
    </aside>
  );
}

function NovaConversa({ aberto, fechar }: { aberto: boolean; fechar: () => void }) {
  const nav = useNavigate();
  const avisar = useAviso();
  const [d, setD] = useState({ telefone: '', nome: '', texto: '' });
  return (
    <Modal titulo="Nova conversa" aberto={aberto} fechar={fechar}>
      <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); try { const r = await api<{ id: string }>('/wa/nova', { body: d }); fechar(); setD({ telefone: '', nome: '', texto: '' }); nav(`/whatsapp/${r.id}`); } catch (err) { avisar((err as Error).message, 'erro'); } }}>
        <input className="campo" placeholder="WhatsApp com DDD" required value={d.telefone} onChange={(e) => setD({ ...d, telefone: e.target.value })} />
        <input className="campo" placeholder="Nome (opcional)" value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} />
        <textarea className="campo min-h-[90px]" placeholder="Mensagem" required value={d.texto} onChange={(e) => setD({ ...d, texto: e.target.value })} />
        <div className="flex justify-end"><button className="btn-principal">Enviar</button></div>
      </form>
    </Modal>
  );
}
