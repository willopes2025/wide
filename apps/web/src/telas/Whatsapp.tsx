import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, LifeBuoy, Pin, Plus, QrCode, Search, Sparkles, RefreshCw, UserPlus, Users, Wifi, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { BotaoAcao, Selo, useClientes } from '../componentes/base';
import { Bolha, Compositor, ImportarConversa, MenuConversa, NovaConversa, rotuloDia } from '../componentes/chat';
import { Avatar, Modal, useAviso, Vazio } from '../componentes/ui';
import { dataHora, quando, reais, telefone } from '../formato';
import { opcoes, rotulo } from '../rotulos';
import type { ConversaItem, Mensagem } from '../tiposChat';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

const FILTROS = [
  { v: '', r: 'Todas' },
  { v: 'nao_lidas', r: 'Não lidas' },
  { v: 'leads', r: 'Leads' },
  { v: 'clientes', r: 'Clientes' },
  { v: 'sem', r: 'Sem vínculo' },
  { v: 'grupos', r: 'Grupos' },
  { v: 'arquivadas', r: 'Arquivadas' },
];

/** Chat do WhatsApp da Wide, no modelo do chat da Aritana: lista | conversa | card do lead/cliente. */
export function Whatsapp() {
  const { id } = useParams();
  const nav = useNavigate();
  const [filtro, setFiltro] = useState('');
  const [busca, setBusca] = useState('');
  const [nova, setNova] = useState(false);
  const [importar, setImportar] = useState(false);
  const [qr, setQr] = useState(false);
  const num = useQuery({ queryKey: ['wa', 'numero'], queryFn: () => api<L>('/wa/numero'), refetchInterval: (q) => (q.state.data?.estado === 'open' ? 60_000 : qr ? 4_000 : 30_000) });
  const params = new URLSearchParams();
  if (filtro) params.set('filtro', filtro);
  if (busca.trim()) params.set('busca', busca.trim());
  const grupos = useQuery({ queryKey: ['wa', 'grupos'], queryFn: () => api<{ suportado: boolean; ligado: boolean }>('/wa/numero/grupos'), enabled: filtro === 'grupos' });
  const [mudandoGrupos, setMudandoGrupos] = useState(false);
  const avisarGrupos = useAviso();
  const ligarGrupos = async (ligar: boolean) => {
    setMudandoGrupos(true);
    try {
      await api('/wa/numero/grupos', { body: { ligar } });
      await grupos.refetch();
    } catch (e) {
      avisarGrupos((e as Error).message, 'erro');
    } finally {
      setMudandoGrupos(false);
    }
  };
  const [buscandoFalta, setBuscandoFalta] = useState(false);
  const buscarFalta = async () => {
    setBuscandoFalta(true);
    try {
      const r = await api<{ recuperadas: number }>('/wa/numero/recuperar', { body: { horas: 48 } });
      avisarGrupos(r.recuperadas ? `${r.recuperadas} mensagem(ns) que faltavam foram trazidas.` : 'Nenhuma mensagem faltando nas últimas 48 h.');
      lista.refetch();
    } catch (e) {
      avisarGrupos((e as Error).message, 'erro');
    } finally {
      setBuscandoFalta(false);
    }
  };
  const lista = useQuery({ queryKey: ['conversas', params.toString()], queryFn: () => api<ConversaItem[]>(`/conversas?${params}`), refetchInterval: 5_000 });
  const atual = lista.data?.find((c) => c.id === id);
  const conectado = num.data?.estado === 'open';
  // "connecting" (o WhatsApp está se reconectando sozinho) ou falha momentânea na consulta: não é desconexão.
  const transitorio = ['connecting', 'verificando'].includes(num.data?.estado) || (!num.data && num.isLoading);
  useEffect(() => { if (conectado && !num.data?.externo) setQr(false); }, [conectado, num.data?.externo]);
  const semWebhook = num.data?.externo && num.data?.provedor === 'evolution' && conectado && !num.data?.recebendo;

  return (
    <div className="-mx-4 -my-6 grid h-[calc(100vh-61px)] grid-cols-[340px_minmax(0,1fr)] lg:-mx-8 xl:grid-cols-[340px_minmax(0,1fr)_320px]">
      <aside className="flex min-h-0 flex-col border-r border-linha bg-white">
        <div className="space-y-3 border-b border-linha p-4">
          <div className="flex items-center gap-2">
            <h1 className="flex-1 text-[20px] font-semibold">Chat</h1>
            <button onClick={() => setQr(true)} className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] ${conectado ? 'bg-ok-claro text-ok' : transitorio ? 'bg-papel text-apoio' : 'bg-wide-claro text-wide-escuro'}`} title="Número da Wide">
              {conectado ? <Wifi size={13} /> : <WifiOff size={13} />}{conectado ? telefone(num.data?.telefone) || 'conectado' : transitorio ? 'reconectando…' : 'conectar WhatsApp'}
            </button>
          </div>
          {semWebhook && <button onClick={() => setQr(true)} className="w-full rounded-bloco bg-wide-claro px-3 py-2 text-left text-[13px] text-wide-escuro">As mensagens do número ainda vão para outro sistema. Toque para receber no Hub.</button>}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-suave" />
              <input className="campo pl-9" placeholder="Nome, empresa ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            <button className="btn-leve h-[42px] w-[42px] shrink-0 rounded-full p-0" title="Buscar mensagens que não chegaram (últimas 48 h)" aria-label="Buscar mensagens que faltaram" disabled={buscandoFalta} onClick={buscarFalta}><RefreshCw size={17} className={buscandoFalta ? 'animate-spin' : ''} /></button>
            <button className="btn-leve h-[42px] w-[42px] shrink-0 rounded-full p-0" title="Importar conversa de um contato" aria-label="Importar conversa" onClick={() => setImportar(true)}><History size={18} /></button>
            <button className="btn-principal h-[42px] w-[42px] shrink-0 rounded-full p-0" title="Nova conversa" aria-label="Nova conversa" onClick={() => setNova(true)}><Plus size={19} /></button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTROS.map((f) => (
              <button key={f.v} onClick={() => setFiltro(f.v)} className={`rounded-full px-3 py-1 text-[13px] ${filtro === f.v ? 'bg-tinta text-white' : 'bg-papel text-apoio hover:text-tinta'}`}>{f.r}</button>
            ))}
          </div>
        </div>
        {filtro === 'grupos' && grupos.data?.suportado && (
          <div className="mx-3 mb-2 flex items-center gap-2 rounded-lg bg-papel px-3 py-2 text-[12.5px] text-apoio">
            <Users size={15} className="shrink-0" />
            <span className="flex-1">{grupos.data.ligado ? 'Grupos ligados: as mensagens novas dos seus grupos chegam aqui (não viram lead e a IA do suporte não lê).' : 'Os grupos estão desligados no WhatsApp conectado. Ligue para as mensagens dos seus grupos aparecerem aqui.'}</span>
            <button className={grupos.data.ligado ? 'text-[12.5px] underline' : 'btn-principal py-1.5 text-[12.5px]'} disabled={mudandoGrupos} onClick={() => ligarGrupos(!grupos.data!.ligado)}>{grupos.data.ligado ? 'Desligar' : 'Ligar grupos'}</button>
          </div>
        )}
        <ul className="min-h-0 flex-1 overflow-y-auto rolagem">
          {lista.data?.length === 0 && <Vazio titulo="Nenhuma conversa aqui" texto={conectado ? 'Quando alguém mandar mensagem para o WhatsApp da Wide, aparece nesta lista.' : 'Conecte o WhatsApp da Wide para as conversas chegarem aqui.'} acao={!conectado ? <button className="btn-principal" onClick={() => setQr(true)}>Conectar WhatsApp</button> : undefined} />}
          {lista.data?.map((c) => {
            const cor = c.clienteCor ?? (c.leadId ? '#A6600A' : '#9A9AA3');
            return (
              <li key={c.id}>
                <button onClick={() => nav(`/whatsapp/${c.id}`)} className={`flex w-full gap-3 border-b border-linha/70 py-3 pl-3 pr-4 text-left transition ${c.id === id ? 'bg-papel' : 'hover:bg-papel/60'}`} style={{ boxShadow: `inset 3px 0 0 ${cor}` }}>
                  <Avatar nome={c.nome ?? c.telefone} cor={cor} tamanho={40} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      {c.fixada && <Pin size={13} className="shrink-0 self-center text-suave" />}
                      {c.grupo && <Users size={13} className="shrink-0 self-center text-suave" />}
                      <span className={`truncate ${c.naoLidas ? 'font-semibold' : 'font-medium'}`}>{c.nome ?? telefone(c.telefone)}</span>
                      <span className="ml-auto shrink-0 text-[12px] text-suave">{quando(c.ultimaMensagemEm)}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span className={`truncate text-[13.5px] ${c.naoLidas ? 'text-tinta' : 'text-apoio'}`}>{c.ultimoTexto ?? '—'}</span>
                      {c.naoLidas > 0 && <span className="ml-auto shrink-0 rounded-full bg-wide px-1.5 text-[11.5px] font-semibold text-white">{c.naoLidas}</span>}
                    </div>
                    <div className="mt-1.5 truncate text-[12px]">
                      {c.clienteNome ? <span style={{ color: c.clienteCor ?? undefined }}>● {c.clienteNome}</span> : c.leadId ? <span className="text-alerta">● Lead · {rotulo('lead', c.leadEtapa)}</span> : <span className="text-suave">sem vínculo</span>}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      {id ? <ConversaChat key={id} id={id} item={atual} conectado={conectado} aoExcluir={() => nav('/whatsapp')} abrirQr={() => setQr(true)} /> : (
        <section className="grid place-items-center bg-[#efeae2]"><Vazio titulo="Escolha uma conversa" texto="As conversas do WhatsApp da Wide ficam aqui, ligadas aos leads e clientes." /></section>
      )}
      {id && <div className="hidden min-h-0 overflow-y-auto border-l border-linha bg-white xl:block"><CardLateral id={id} /></div>}

      <NovaConversa aberto={nova} fechar={() => setNova(false)} abrir={(x) => nav(`/whatsapp/${x}`)} />
      <ImportarConversa aberto={importar} fechar={() => setImportar(false)} abrir={(x) => nav(`/whatsapp/${x}`)} />
      <Modal titulo="WhatsApp da Wide" aberto={qr} fechar={() => setQr(false)}>{num.data && <Conectar n={num.data} />}</Modal>
    </div>
  );
}

function ConversaChat({ id, item, conectado, aoExcluir, abrirQr }: { id: string; item?: ConversaItem; conectado: boolean; aoExcluir: () => void; abrirQr: () => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [citando, setCitando] = useState<Mensagem | null>(null);
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [importando, setImportando] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const noFim = useRef(true);
  const q = useQuery({ queryKey: ['conversa', id], queryFn: () => api<{ conversa: { naoLidas: number; telefone: string; nomeContato: string | null; fixada: boolean }; mensagens: Mensagem[] }>(`/conversas/${id}`), refetchInterval: 4_000 });
  const total = q.data?.mensagens.length ?? 0;
  const ultimaId = q.data?.mensagens[total - 1]?.id;
  useEffect(() => { const el = area.current; if (el && noFim.current) el.scrollTop = el.scrollHeight; }, [ultimaId, total]);
  useEffect(() => { if (q.data?.conversa.naoLidas) api(`/conversas/${id}/lida`, { method: 'POST' }).then(() => qc.invalidateQueries({ queryKey: ['conversas'] })); }, [q.data?.conversa.naoLidas, id, qc]);
  const atualizar = () => { qc.invalidateQueries({ queryKey: ['conversa', id] }); qc.invalidateQueries({ queryKey: ['conversas'] }); };
  const reagir = useMutation({ mutationFn: ({ m, emoji }: { m: Mensagem; emoji: string }) => api(`/mensagens/${m.id}/reagir`, { body: { emoji } }), onSuccess: atualizar, onError: (e) => avisar((e as Error).message, 'erro') });
  const apagar = useMutation({ mutationFn: (m: Mensagem) => api(`/mensagens/${m.id}`, { method: 'DELETE' }), onSuccess: () => { avisar('Mensagem apagada para todos.'); atualizar(); }, onError: (e) => avisar((e as Error).message, 'erro') });
  const renomear = useMutation({ mutationFn: (nome: string) => api(`/conversas/${id}/contato`, { method: 'PATCH', body: { nome } }), onSuccess: () => { setRenomeando(null); atualizar(); }, onError: (e) => avisar((e as Error).message, 'erro') });
  const d = q.data;
  const nome = item?.nome ?? d?.conversa.nomeContato ?? telefone(d?.conversa.telefone);
  return (
    <section className="flex min-h-0 flex-col bg-[#efeae2]">
      <header className="flex items-center gap-3 border-b border-linha bg-white px-5 py-2.5">
        <Avatar nome={nome} cor={item?.clienteCor ?? (item?.leadId ? '#A6600A' : '#62626B')} />
        <div className="min-w-0 flex-1">
          {renomeando !== null ? (
            <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (renomeando.trim()) renomear.mutate(renomeando.trim()); }}>
              <input autoFocus className="campo py-1.5" value={renomeando} maxLength={120} onChange={(e) => setRenomeando(e.target.value)} />
              <button className="btn-principal px-3 py-1.5">Salvar</button>
              <button type="button" className="btn-fantasma px-2 py-1.5" onClick={() => setRenomeando(null)}>Cancelar</button>
            </form>
          ) : <div className="flex items-center gap-1.5 truncate font-display text-[17px] font-medium">{d?.conversa.fixada && <Pin size={14} className="text-suave" />}{nome}</div>}
          <div className="truncate text-[13px] text-apoio">{telefone(d?.conversa.telefone)}{item?.clienteNome ? ` · ${item.clienteNome}` : item?.leadId ? ' · lead' : ''}</div>
        </div>
        {d && <MenuConversa id={id} nome={nome} telefone={d.conversa.telefone} fixada={d.conversa.fixada} mensagens={d.mensagens} admin aoExcluir={aoExcluir} renomear={() => setRenomeando(nome)} importar={() => setImportando(true)} />}
        {d && <ImportarConversa aberto={importando} fechar={() => setImportando(false)} abrir={() => atualizar()} inicial={{ telefone: d.conversa.telefone.replace(/^55/, ''), nome: d.conversa.nomeContato }} />}
      </header>
      <div ref={area} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 rolagem sm:px-8" onScroll={(e) => { const el = e.currentTarget; noFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120; }}>
        <div className="mx-auto flex max-w-3xl flex-col gap-1.5">
          {d?.mensagens.map((m, i) => {
            const dia = rotuloDia(m.criadoEm);
            const novoDia = i === 0 || rotuloDia(d.mensagens[i - 1].criadoEm) !== dia;
            return (
              <div key={m.id} className={m.reacoes?.length ? 'mb-3' : ''}>
                {novoDia && <div className="my-2 flex justify-center"><span className="rounded-lg bg-white/90 px-3 py-1 text-[12px] font-medium text-apoio shadow-sm first-letter:uppercase">{dia}</span></div>}
                <Bolha m={m} nomeContato={nome} podeAgir={conectado} citar={setCitando} reagir={(x, emoji) => reagir.mutate({ m: x, emoji })} apagar={(x) => apagar.mutate(x)} avisar={(t) => avisar(t)} />
              </div>
            );
          })}
          {d && d.mensagens.length === 0 && <div className="mx-auto mt-10 rounded-xl bg-white/90 px-4 py-3 text-center text-[13.5px] text-apoio shadow-sm">Conversa nova. Escreva a primeira mensagem abaixo.</div>}
        </div>
      </div>
      {d && (
        <Compositor conversaId={id} empresaId="wide" bloqueado={!conectado} nomeContato={nome} citando={citando} limparCitacao={() => setCitando(null)} aoEnviar={() => { noFim.current = true; }}
          aviso={!conectado ? <div className="mb-2 flex items-center gap-2 rounded-xl bg-alerta-claro px-3 py-2 text-[13px] text-alerta">O WhatsApp da Wide está desconectado. Dá para anotar; para enviar, <button className="underline" onClick={abrirQr}>conecte o número</button>.</div> : null} />
      )}
    </section>
  );
}

function CardLateral({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['wa', 'conversa', id], queryFn: () => api<L>(`/wa/conversas/${id}`), refetchInterval: 15_000 });
  if (!q.data) return null;
  return <Lateral c={q.data} />;
}

export function Conectar({ n }: { n: L }) {
  const qc = useQueryClient();
  if (n.externo) {
    return (
      <div className="space-y-4">
        <p className="text-apoio">O chat usa o WhatsApp de Configurações › WhatsApp ({n.provedor === 'zapi' ? 'Z-API' : 'Evolution'}, instância <b>{n.instancia}</b>). Não precisa ler QR code aqui.</p>
        <div className="rounded-bloco bg-papel p-4 text-[14px]">
          {n.erro ? <p className="text-wide">Não consegui falar com o servidor: {n.erro}</p>
            : n.estado === 'open' ? <p className="font-medium text-ok">Conectado{n.telefone ? `: ${telefone(n.telefone)}` : ''} {n.nomePerfil ? `(${n.nomePerfil})` : ''}</p>
            : n.qr ? <div className="grid place-items-center"><img src={n.qr} alt="QR code" className="h-56 w-56" /><p className="mt-2">O número caiu na instância. Leia o QR code para reconectar.</p></div>
            : <p className="text-wide">Instância desconectada ({n.estado}).</p>}
        </div>
        {n.provedor === 'evolution' && (
          <div className="rounded-bloco border border-linha p-4 text-[14px]">
            <div className="font-medium">Receber as mensagens no Hub</div>
            {n.recebendo ? <p className="mt-1 text-ok">Ligado: as mensagens novas já chegam aqui.</p> : (
              <>
                <p className="mt-1 text-apoio">Hoje a instância manda as mensagens para: <span className="break-all font-mono text-[12.5px]">{n.webhookAtual || 'nenhum lugar'}</span></p>
                <p className="mt-1 text-apoio">Ligando, ela passa a mandar para o Hub. Se esse endereço acima é de outro sistema (Widezap, robô etc.), ele deixa de receber.</p>
                <div className="mt-3"><BotaoAcao rotulo="Receber no Hub" classe="btn-principal" caminho="/wa/numero/receber-no-hub" confirmar={n.webhookAtual ? `Trocar o webhook da instância ${n.instancia} (${n.webhookAtual}) pelo do Hub?` : undefined} aoTerminar={() => qc.invalidateQueries({ queryKey: ['wa'] })} ok="Pronto: as mensagens novas chegam no Hub." /></div>
              </>
            )}
          </div>
        )}
        {n.provedor === 'zapi' && <p className="text-[13px] text-apoio">Na Z-API, em Webhooks › Ao receber, cole: <span className="break-all font-mono">{n.webhookNosso}</span></p>}
      </div>
    );
  }
  return (
    <div>
      <p className="mb-4 text-apoio">Conecte o número da Wide por QR code. As conversas viram o CRM: quem já é cliente cai no cliente, quem é novo vira lead no Comercial.</p>
      <div className="grid place-items-center rounded-bloco bg-papel p-6 text-center">
        {!n.instalado ? <p className="text-apoio">O servidor de QR code ainda não está instalado nesta VPS.</p> : n.qr ? (
          <>
            <img src={n.qr} alt="QR code" className="h-64 w-64" />
            <p className="mt-3 text-[14px]">No celular: WhatsApp › Aparelhos conectados › Conectar um aparelho.</p>
            <p className="mt-1 text-[12.5px] text-suave">A tela atualiza sozinha quando conectar.</p>
          </>
        ) : n.estado === 'open' ? (
          <div className="space-y-3"><p className="font-medium text-ok">Conectado: {telefone(n.telefone)} {n.nomePerfil ? `(${n.nomePerfil})` : ''}</p><BotaoAcao rotulo="Desconectar" classe="btn-leve" caminho="/wa/numero/desconectar" confirmar="Desconectar o WhatsApp da Wide do Hub?" /></div>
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

function Lateral({ c }: { c: L }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const clientes = useClientes();
  const atualizarLead = async (body: L) => { await api(`/r/leads/${c.lead_id}`, { method: 'PATCH', body }); qc.invalidateQueries({ queryKey: ['wa'] }); };
  return (
    <aside className="space-y-4 p-4 text-[14px]">
      {c.cliente_id ? (
        <div>
          <div className="rotulo">Cliente</div>
          <Link to={`/clientes/${c.cliente_id}`} className="font-semibold hover:underline" style={{ color: c.cliente_cor }}>{c.cliente_nome}</Link>
          {c.contato_nome && <div className="text-apoio">{c.contato_nome}</div>}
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
        <div className="rotulo">Tópicos no Suporte</div>
        {c.chamados.length ? c.chamados.map((h: L) => <Link key={h.id} to={`/suporte/${h.id}`} className="flex items-center gap-2 py-0.5 hover:underline"><span className="text-suave">#{h.numero}</span><span className="flex-1 truncate">{h.titulo}</span>{h.criado_pela_ia && <Sparkles size={12} className="text-suave" />}<Selo grupo="chamado" v={h.status} pequeno /></Link>) : <div className="text-[13px] text-suave">Nenhum aberto.</div>}
        <div className="mt-2 rounded-lg bg-papel p-2.5 text-[12.5px] text-apoio">
          {c.ia_ignorar ? 'A IA não lê esta conversa.' : c.ia_pessoal ? 'A IA achou que é conversa pessoal e não cria tópicos aqui.' : 'A IA lê as mensagens que chegam e cria tópicos no Suporte sozinha.'}
          {c.ia_lido_ate && !c.ia_ignorar && <div className="text-suave">Leu até {dataHora(c.ia_lido_ate)}</div>}
          <div className="mt-2 flex flex-wrap gap-2">
            {!c.ia_ignorar && <BotaoAcao rotulo="Ler agora" classe="btn-leve px-2 py-1 text-[12px]" icone={<Sparkles size={12} />} caminho={`/wa/conversas/${c.id}/triar`} aoTerminar={() => qc.invalidateQueries({ queryKey: ['wa'] })} ok="Conversa lida." />}
            <button className="btn-fantasma px-2 py-1 text-[12px]" onClick={async () => { await api(`/wa/conversas/${c.id}/ia`, { body: { ignorar: !c.ia_ignorar } }); qc.invalidateQueries({ queryKey: ['wa'] }); }}>{c.ia_ignorar ? 'Voltar a ler' : 'Não ler (pessoal)'}</button>
          </div>
        </div>
        <BotaoAcao rotulo="Abrir tópico com esta conversa" classe="btn-leve mt-2 w-full" icone={<LifeBuoy size={14} />} caminho={`/wa/conversas/${c.id}/chamado`} aoTerminar={(r) => nav(`/suporte/${r.id}`)} ok="Tópico aberto." />
      </div>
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

