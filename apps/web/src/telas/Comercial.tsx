import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Plus, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Abas, BotaoAcao, Cabecalho, Carregando, col, Copiar, Crud, EditarRegistro, Formulario, Selo } from '../componentes/base';
import { Modal, useAviso } from '../componentes/ui';
import { CAMPOS } from '../campos';
import { data, dataHora, linkPortal, reais, reaisCurto, telefone } from '../formato';
import { cor, rotulo } from '../rotulos';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;
const ETAPAS = ['novo', 'contato', 'diagnostico', 'proposta', 'negociacao', 'ganho', 'perdido'];

export function Comercial() {
  const [aba, setAba] = useState<'funil' | 'propostas' | 'servicos'>('funil');
  const [lead, setLead] = useState<L | null>(null);
  return (
    <div>
      <Cabecalho titulo="Comercial" sub="Leads chegando para a Wide, propostas e conversão em cliente." acoes={<button className="btn-principal" onClick={() => setLead({ etapa: 'novo', origem: 'whatsapp' })}><Plus size={16} /> Novo lead</button>} />
      <Abas ativa={aba} mudar={setAba} abas={[{ v: 'funil', t: 'Funil' }, { v: 'propostas', t: 'Propostas' }, { v: 'servicos', t: 'Serviços e preços' }]} />
      {aba === 'funil' && <Funil abrir={setLead} />}
      {aba === 'propostas' && <Propostas />}
      {aba === 'servicos' && (
        <Crud recurso="servicos" titulo="Novo serviço" campos={CAMPOS.servicos} novoPadrao={{ tipo: 'outro', modelo: 'mensal', ativo: true }}
          colunas={[col.texto('Serviço', 'nome'), col.selo('Tipo', 'tipo', 'servico'), col.selo('Cobrança', 'modelo', 'modelo'), col.reais('Preço de referência', 'preco_centavos'), { r: 'Ativo', v: (l) => (l.ativo ? 'sim' : 'não') }]} />
      )}
      <LeadModal lead={lead} fechar={() => setLead(null)} />
    </div>
  );
}

function Funil({ abrir }: { abrir: (l: L) => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['r', 'leads'], queryFn: () => api<L[]>('/r/leads') });
  const [arrastando, setArrastando] = useState<string | null>(null);
  if (!q.data) return <Carregando />;
  const mover = async (id: string, etapa: string) => {
    await api(`/r/leads/${id}`, { method: 'PATCH', body: { etapa } });
    qc.invalidateQueries({ queryKey: ['r', 'leads'] });
  };
  return (
    <div className="flex gap-3 overflow-x-auto pb-4 rolagem">
      {ETAPAS.map((e) => {
        const itens = q.data.filter((l) => l.etapa === e);
        const soma = itens.reduce((a, l) => a + (l.valor_estimado_centavos ?? 0), 0);
        return (
          <div key={e} className="flex w-[270px] shrink-0 flex-col rounded-bloco bg-black/[0.035] p-2" onDragOver={(ev) => ev.preventDefault()} onDrop={() => arrastando && mover(arrastando, e)}>
            <div className="mb-2 flex items-center justify-between px-2 pt-1">
              <span className="flex items-center gap-2 text-[14px] font-semibold"><span className="h-2 w-2 rounded-full" style={{ background: cor('lead', e) }} />{rotulo('lead', e)} <span className="font-normal text-apoio">{itens.length}</span></span>
              {soma > 0 && <span className="valor text-[12px] text-apoio">{reaisCurto(soma)}</span>}
            </div>
            <div className="flex min-h-[60px] flex-col gap-2">
              {itens.map((l) => (
                <div key={l.id} draggable onDragStart={() => setArrastando(l.id)} onDragEnd={() => setArrastando(null)} onClick={() => abrir(l)} className="bloco cursor-pointer p-3 text-[13.5px] hover:border-tinta/30">
                  <div className="font-medium">{l.empresa || l.nome}</div>
                  {l.empresa && <div className="text-[12.5px] text-apoio">{l.nome}</div>}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><Selo grupo="origem" v={l.origem} pequeno />{l.valor_estimado_centavos ? <span className="valor text-[12px]">{reais(l.valor_estimado_centavos)}</span> : null}</div>
                  {Number(l.proposta_visualizacoes) > 0 && <div className="mt-1.5 flex items-center gap-1 text-[12px] text-ok"><Eye size={13} /> Proposta vista {l.proposta_visualizacoes}x · {dataHora(l.proposta_vista_em)}</div>}
                  {l.proxima_acao && <div className={`mt-1.5 text-[12px] ${l.proxima_acao_em && l.proxima_acao_em < new Date().toISOString().slice(0, 10) ? 'text-wide' : 'text-apoio'}`}>→ {l.proxima_acao}{l.proxima_acao_em ? ` (${data(l.proxima_acao_em)})` : ''}</div>}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LeadModal({ lead, fechar }: { lead: L | null; fechar: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const avisar = useAviso();
  const [proposta, setProposta] = useState<L | null>(null);
  if (!lead) return null;
  return (
    <>
      <Modal titulo={lead.id ? lead.empresa || lead.nome : 'Novo lead'} aberto={!!lead && !proposta} fechar={fechar} largura={720}>
        {lead.id && (
          <div className="mb-5 flex flex-wrap gap-2">
            {lead.telefone && <a className="btn-leve" href={`https://wa.me/${lead.telefone.replace(/\D/g, '').replace(/^(?!55)/, '55')}`} target="_blank" rel="noreferrer">WhatsApp {telefone(lead.telefone)}</a>}
            <button className="btn-leve" onClick={() => setProposta({ lead_id: lead.id, titulo: `Proposta — ${lead.empresa || lead.nome}`, itens: [], mostrar_preco: true })}>Criar proposta</button>
            {lead.cliente_id ? <button className="btn-leve" onClick={() => nav(`/clientes/${lead.cliente_id}`)}>Abrir cliente</button> : (
              <BotaoAcao rotulo="Fechou! Virar cliente" classe="btn-principal" caminho={`/leads/${lead.id}/converter`} confirmar="Criar o cliente com estes dados (e os da Receita, se tiver CNPJ)?" aoTerminar={(r) => { fechar(); nav(`/clientes/${r.cliente_id}`); }} ok="Cliente criado." />
            )}
          </div>
        )}
        <Formulario campos={CAMPOS.leads} inicial={lead}
          salvar={async (d) => { await (lead.id ? api(`/r/leads/${lead.id}`, { method: 'PATCH', body: d }) : api('/r/leads', { body: d })); qc.invalidateQueries(); avisar('Salvo.'); fechar(); }}
          excluir={lead.id ? async () => { await api(`/r/leads/${lead.id}`, { method: 'DELETE' }); qc.invalidateQueries(); fechar(); } : undefined} />
      </Modal>
      <PropostaModal proposta={proposta} fechar={() => { setProposta(null); fechar(); }} />
    </>
  );
}

function Propostas() {
  const [p, setP] = useState<L | null>(null);
  const q = useQuery({ queryKey: ['r', 'propostas'], queryFn: () => api<L[]>('/r/propostas') });
  return (
    <div>
      <div className="mb-3 flex justify-end"><button className="btn-principal" onClick={() => setP({ titulo: 'Proposta', itens: [], mostrar_preco: true })}><Plus size={16} /> Nova proposta</button></div>
      <div className="bloco divide-y divide-linha">
        {!q.data ? <Carregando /> : !q.data.length ? <div className="p-8 text-center text-apoio">Nenhuma proposta.</div> : q.data.map((x) => (
          <button key={x.id} onClick={() => setP(x)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-papel">
            <div className="flex-1"><div className="font-medium">{x.titulo}</div><div className="text-[12.5px] text-apoio">{x.cliente_nome ?? x.lead_nome ?? '—'}{x.validade ? ` · válida até ${data(x.validade)}` : ''}</div></div>
            <Aberturas p={x} />
            <span className="valor">{x.mostrar_preco ? reais(x.valor_total_centavos) : 'sem preço'}</span>
            <Selo grupo="proposta" v={x.status} pequeno />
          </button>
        ))}
      </div>
      <PropostaModal proposta={p} fechar={() => setP(null)} />
    </div>
  );
}

function PropostaModal({ proposta, fechar }: { proposta: L | null; fechar: () => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const nav = useNavigate();
  const servicos = useQuery({ queryKey: ['r', 'servicos'], queryFn: () => api<L[]>('/r/servicos?ativo=true') });
  const leads = useQuery({ queryKey: ['r', 'leads'], queryFn: () => api<L[]>('/r/leads') });
  const [itens, setItens] = useState<L[]>([]);
  const [chave, setChave] = useState<string | null>(null);
  if (proposta && chave !== (proposta.id ?? 'novo')) {
    setChave(proposta.id ?? 'novo');
    setItens(proposta.itens ?? []);
  }
  if (!proposta) return null;
  const total = itens.reduce((a, i) => a + (i.valor_centavos ?? 0) * (i.quantidade ?? 1), 0);
  const link = proposta.token ? linkPortal(`/portal/proposta/${proposta.token}`) : '';
  return (
    <Modal titulo={proposta.id ? 'Proposta' : 'Nova proposta'} aberto fechar={() => { setChave(null); fechar(); }} largura={820}>
      {proposta.id && (
        <div className="mb-5 flex flex-wrap gap-2">
          <BotaoAcao rotulo="Enviar ao cliente" classe="btn-principal" caminho={`/propostas/${proposta.id}/enviar`} ok="Proposta enviada." />
          <Copiar texto={link} />
          <a className="btn-leve" href={link} target="_blank" rel="noreferrer">Ver como o cliente</a>
          {proposta.status === 'aceita' && <BotaoAcao rotulo="Gerar contrato" caminho={`/propostas/${proposta.id}/contrato`} aoTerminar={(r) => nav(`/contratos/${r.id}`)} ok="Contrato criado em rascunho." />}
        </div>
      )}
      {proposta.id && <Apresentacao proposta={proposta} />}
      <Formulario
        campos={[
          { k: 'titulo', r: 'Título', obrigatorio: true, largo: true },
          { k: 'lead_id', r: 'Lead', tipo: 'opcoes', opcoes: (leads.data ?? []).map((l) => ({ v: l.id, t: l.empresa || l.nome })) },
          { k: 'cliente_id', r: 'ou Cliente', tipo: 'cliente' },
          { k: 'validade', r: 'Válida até', tipo: 'data' },
          { k: 'status', r: 'Status', tipo: 'opcoes', grupo: 'proposta' },
          { k: 'mostrar_preco', r: 'Mostrar preços ao cliente', tipo: 'bool', ajuda: 'Desligue para negociar o valor pessoalmente.' },
          { k: 'video_url', r: 'Link do vídeo da proposta' },
          { k: 'pdf_url', r: 'Link do PDF', largo: true },
          { k: 'conteudo', r: 'Texto da proposta (diagnóstico, solução, como funciona)', tipo: 'area', largo: true },
        ]}
        inicial={proposta}
        extra={() => (
          <div className="mt-5">
            <div className="rotulo">Itens</div>
            <div className="space-y-2">
              {itens.map((i, n) => (
                <div key={n} className="grid grid-cols-[1fr_110px_120px_32px] items-center gap-2">
                  <input className="campo py-2" value={i.servico ?? ''} placeholder="Serviço" onChange={(e) => setItens(itens.map((x, k) => (k === n ? { ...x, servico: e.target.value } : x)))} />
                  <select className="campo py-2" value={i.modelo ?? 'mensal'} onChange={(e) => setItens(itens.map((x, k) => (k === n ? { ...x, modelo: e.target.value } : x)))}><option value="mensal">mensal</option><option value="projeto">projeto</option><option value="hora">hora</option></select>
                  <input className="campo valor py-2" placeholder="R$" defaultValue={i.valor_centavos ? (i.valor_centavos / 100).toFixed(2).replace('.', ',') : ''} onChange={(e) => setItens(itens.map((x, k) => (k === n ? { ...x, valor_centavos: Math.round(Number(e.target.value.replace(/\./g, '').replace(',', '.')) * 100) || 0 } : x)))} />
                  <button type="button" onClick={() => setItens(itens.filter((_, k) => k !== n))}><Trash2 size={15} className="text-suave" /></button>
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select className="campo w-auto py-2" value="" onChange={(e) => { const s = servicos.data?.find((x) => x.id === e.target.value); if (s) setItens([...itens, { servico: s.nome, descricao: s.descricao, modelo: s.modelo, valor_centavos: s.preco_centavos ?? 0, quantidade: 1 }]); }}>
                <option value="">+ Adicionar serviço do catálogo…</option>
                {(servicos.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
              <button type="button" className="btn-fantasma" onClick={() => setItens([...itens, { servico: '', modelo: 'projeto', valor_centavos: 0, quantidade: 1 }])}>+ Item livre</button>
              <span className="valor ml-auto font-semibold">Total: {reais(total)}</span>
            </div>
          </div>
        )}
        salvar={async (d) => {
          const body = { ...d, itens, valor_total_centavos: total };
          const r = await (proposta.id ? api(`/r/propostas/${proposta.id}`, { method: 'PATCH', body }) : api('/r/propostas', { body }));
          qc.invalidateQueries();
          avisar('Proposta salva.');
          if (!proposta.id) { setChave(null); fechar(); return r; }
        }}
        excluir={proposta.id ? async () => { await api(`/r/propostas/${proposta.id}`, { method: 'DELETE' }); qc.invalidateQueries(); fechar(); } : undefined}
      />
    </Modal>
  );
}

function Aberturas({ p }: { p: L }) {
  const n = Number(p.visualizacoes ?? 0);
  if (n > 0) return <span className="flex items-center gap-1 text-[12.5px] text-ok" title={`Primeira: ${dataHora(p.primeira_visualizacao_em)}`}><Eye size={14} /> {n}x · {dataHora(p.ultima_visualizacao_em)}</span>;
  if (p.status === 'enviada' || p.tem_apresentacao) return <span className="text-[12.5px] text-apoio">não aberta</span>;
  return null;
}

const tempo = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}min ${String(s % 60).padStart(2, '0')}s`);

/** Apresentação em HTML com link rastreado e a lista de aberturas do cliente. */
function Apresentacao({ proposta }: { proposta: L }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [enviando, setEnviando] = useState(false);
  const visitas = useQuery({ queryKey: ['visitas', proposta.id], queryFn: () => api<L[]>(`/propostas/${proposta.id}/visitas`), refetchInterval: 30_000 });
  const link = linkPortal(`/portal/p/${proposta.token}`);
  const subir = async (f?: File) => {
    if (!f) return;
    setEnviando(true);
    try {
      await api(`/propostas/${proposta.id}/apresentacao`, { body: { html: await f.text() } });
      qc.invalidateQueries();
      avisar('Apresentação publicada.');
    } catch (e) { avisar((e as Error).message, 'erro'); } finally { setEnviando(false); }
  };
  const lista = visitas.data ?? [];
  return (
    <div className="bloco mb-5 p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="font-semibold">Apresentação (link rastreado)</span>
        {proposta.tem_apresentacao ? <span className="text-[12.5px] text-ok">publicada</span> : <span className="text-[12.5px] text-apoio">nenhuma ainda</span>}
        <label className="btn-leve ml-auto cursor-pointer"><Upload size={15} /> {enviando ? 'Enviando…' : proposta.tem_apresentacao ? 'Trocar HTML' : 'Enviar HTML'}
          <input type="file" accept=".html,.htm,text/html" className="hidden" onChange={(e) => subir(e.target.files?.[0])} />
        </label>
      </div>
      {proposta.tem_apresentacao && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <code className="rounded bg-papel px-2 py-1 text-[12.5px]">{link}</code>
          <Copiar texto={link} />
          <a className="btn-leve" href={`${link}?previa=1`} target="_blank" rel="noreferrer">Ver (não conta como abertura)</a>
        </div>
      )}
      <div className="text-[13px]">
        <div className="mb-1 flex items-center gap-1 font-medium"><Eye size={14} /> {lista.length ? `Aberta ${lista.length}x` : 'Ainda não foi aberta pelo cliente'}</div>
        {lista.slice(0, 20).map((v) => (
          <div key={v.id} className="flex gap-3 border-t border-linha py-1.5 text-apoio">
            <span className="w-[110px] text-tinta">{dataHora(v.aberta_em)}</span>
            <span className="flex-1">{v.dispositivo} · {v.sistema} · {v.navegador}</span>
            <span>{tempo(Number(v.segundos ?? 0))} na página</span>
          </div>
        ))}
      </div>
    </div>
  );
}
