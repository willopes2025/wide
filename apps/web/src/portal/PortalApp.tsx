import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, ExternalLink, FileSignature, LifeBuoy, LogOut, MessageSquare, Paperclip, Pencil, ShieldCheck, Upload, Users, Wallet } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { Link, Route, Routes, useParams } from 'react-router-dom';
import { api, apiPortal, lerArquivo, tokenPortal } from '../api';
import { Selo } from '../componentes/base';
import { useAviso } from '../componentes/ui';
import { data, dataHora, diaSemana, reais } from '../formato';
import { rotulo } from '../rotulos';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

export function PortalApp() {
  return (
    <Routes>
      <Route index element={<Inicio />} />
      <Route path="aprovar/:token" element={<AprovarPlano />} />
      <Route path="contrato/:token" element={<AssinarContrato />} />
      <Route path="proposta/:token" element={<VerProposta />} />
      <Route path="chamado/:token" element={<VerChamado />} />
    </Routes>
  );
}

function Moldura({ children, cor = '#D0121B', titulo, sub, direita }: { children: ReactNode; cor?: string; titulo?: string; sub?: string; direita?: ReactNode }) {
  return (
    <div className="min-h-full bg-papel">
      <header className="relative overflow-hidden bg-[#070707] text-white">
        <div aria-hidden className="absolute -right-24 -top-32 h-80 w-80 rounded-full opacity-50 blur-3xl" style={{ background: `radial-gradient(circle, ${cor} 0%, transparent 65%)` }} />
        <div className="relative mx-auto flex max-w-4xl items-center gap-3 px-5 py-4">
          <img src="/hub-assets/gota.svg" alt="" className="h-8 w-8" />
          <span className="font-display text-[15px]">Wide <span className="text-wide">|</span> Inteligência Comercial</span>
          <span className="ml-auto">{direita}</span>
        </div>
        {titulo && <div className="relative mx-auto max-w-4xl px-5 pb-7 pt-2"><h1 className="font-display text-[28px] font-semibold text-white">{titulo}</h1>{sub && <p className="mt-1 text-white/65">{sub}</p>}</div>}
      </header>
      <main className="mx-auto max-w-4xl px-5 py-6">{children}</main>
    </div>
  );
}

// ------------------------------------------------------------------ login e início

function Inicio() {
  const [logado, setLogado] = useState(!!tokenPortal.get());
  return logado ? <Painel sair={() => { tokenPortal.set(null); setLogado(false); }} /> : <Entrar entrou={() => setLogado(true)} />;
}

function Entrar({ entrou }: { entrou: () => void }) {
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [etapa, setEtapa] = useState<'email' | 'codigo'>('email');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  return (
    <Moldura titulo="Portal do cliente" sub="Aprovações, chamados, faturas e o andamento do seu projeto.">
      <form className="bloco mx-auto max-w-sm p-6" onSubmit={async (e) => {
        e.preventDefault(); setErro(''); setOcupado(true);
        try {
          if (etapa === 'email') { await api('/portal/codigo', { body: { email } }); setEtapa('codigo'); }
          else { const r = await api<{ token: string }>('/portal/entrar', { body: { email, codigo } }); tokenPortal.set(r.token); entrou(); }
        } catch (err) { setErro((err as Error).message); } finally { setOcupado(false); }
      }}>
        {etapa === 'email' ? (
          <label className="block"><span className="rotulo">Seu e-mail</span><input className="campo" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        ) : (
          <>
            <p className="mb-3 text-[14px] text-apoio">Se o e-mail estiver cadastrado, enviamos um código de 6 dígitos para ele (e para o seu WhatsApp).</p>
            <label className="block"><span className="rotulo">Código</span><input className="campo valor text-center text-[22px] tracking-[0.4em]" inputMode="numeric" maxLength={6} required autoFocus value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} /></label>
          </>
        )}
        {erro && <p className="mt-3 rounded-xl bg-wide-claro px-3 py-2 text-[13.5px] text-wide-escuro">{erro}</p>}
        <button className="btn-principal mt-5 w-full py-3" disabled={ocupado}>{ocupado ? 'Aguarde…' : etapa === 'email' ? 'Receber código' : 'Entrar'}</button>
        {etapa === 'codigo' && <button type="button" className="btn-fantasma mt-2 w-full" onClick={() => setEtapa('email')}>Trocar e-mail</button>}
      </form>
    </Moldura>
  );
}

function Cartao({ titulo, icone, children, n }: { titulo: string; icone: ReactNode; children: ReactNode; n?: number }) {
  return (
    <section className="bloco mb-4 p-5">
      <h2 className="mb-3 flex items-center gap-2 text-[17px] font-semibold">{icone}{titulo}{!!n && <span className="rounded-full bg-wide px-2 text-[12px] text-white">{n}</span>}</h2>
      {children}
    </section>
  );
}

function Painel({ sair }: { sair: () => void }) {
  const q = useQuery({ queryKey: ['portal'], queryFn: () => apiPortal<L>('/portal/eu') });
  const qc = useQueryClient();
  const avisar = useAviso();
  const [novo, setNovo] = useState({ assunto: '', descricao: '', urgente: false });
  if (!q.data) return <Moldura><div className="text-apoio">Carregando…</div></Moldura>;
  const d = q.data;
  return (
    <Moldura cor={d.cliente.cor} titulo={`Olá, ${d.contato.nome.split(' ')[0]}`} sub={d.cliente.nome} direita={<button className="flex items-center gap-1 text-[13px] text-white/70 hover:text-white" onClick={sair}><LogOut size={14} /> Sair</button>}>
      {(d.aprovar.length > 0 || d.planos.some((p: L) => ['enviado', 'ajustes'].includes(p.status))) && (
        <Cartao titulo="Para você aprovar" icone={<Check size={18} className="text-wide" />} n={d.aprovar.length}>
          {d.planos.filter((p: L) => ['enviado', 'ajustes'].includes(p.status)).map((p: L) => (
            <Link key={p.id} to={`/portal/aprovar/${p.token}`} className="mb-2 flex items-center gap-3 rounded-xl bg-papel px-4 py-3 hover:bg-linha/60"><span className="flex-1 font-medium">Planejamento de {p.nome}</span><span className="text-[13px] text-apoio">{p.posts} posts</span><Selo grupo="plano" v={p.status} pequeno /></Link>
          ))}
          {d.aprovar.map((p: L) => (
            <Link key={p.id} to={p.plano_token ? `/portal/aprovar/${p.plano_token}` : '#'} className="mb-2 flex items-center gap-3 rounded-xl bg-papel px-4 py-3 hover:bg-linha/60">
              {p.artes?.[0] && <img src={p.artes[0]} className="h-12 w-12 rounded-lg object-cover" alt="" />}
              <span className="flex-1"><span className="font-medium">{p.titulo}</span><br /><span className="text-[12.5px] text-apoio">{data(p.data)}</span></span>
              <Selo grupo="post" v={p.status} pequeno />
            </Link>
          ))}
        </Cartao>
      )}

      {d.pedidos.length > 0 && (
        <Cartao titulo="Fotos e vídeos que precisamos da sua equipe" icone={<Users size={18} />}>
          {d.pedidos.map((p: L) => <Pedido key={p.id} p={p} />)}
        </Cartao>
      )}

      {d.projetos.length > 0 && (
        <Cartao titulo="Andamento do seu projeto" icone={<CheckCircle2 size={18} />}>
          {d.projetos.map((p: L) => {
            const pct = Number(p.total) ? Math.round((Number(p.feitas) / Number(p.total)) * 100) : 0;
            return (
              <div key={p.id} className="mb-4 last:mb-0">
                <div className="mb-1 flex items-center justify-between"><span className="font-medium">{p.nome}</span><span className="valor text-[13px]">{pct}%</span></div>
                <div className="h-2 rounded-full bg-papel"><div className="h-2 rounded-full bg-wide" style={{ width: `${pct}%` }} /></div>
                <div className="mt-2 flex flex-wrap gap-1.5">{(p.etapas ?? []).map((e: L) => <span key={e.nome} className={`rounded-full px-2.5 py-0.5 text-[12px] ${e.status === 'concluida' ? 'bg-ok-claro text-ok' : e.status === 'andamento' ? 'bg-[#2563EB]/10 text-[#2563EB]' : 'bg-papel text-apoio'}`}>{e.status === 'concluida' ? '✓ ' : ''}{e.nome}</span>)}</div>
              </div>
            );
          })}
        </Cartao>
      )}

      <Cartao titulo="Suporte" icone={<LifeBuoy size={18} />}>
        <form className="mb-4 space-y-2 rounded-xl bg-papel p-4" onSubmit={async (e) => {
          e.preventDefault();
          try { const r = await apiPortal<L>('/portal/chamados', { body: novo }); setNovo({ assunto: '', descricao: '', urgente: false }); qc.invalidateQueries({ queryKey: ['portal'] }); avisar(`Chamado #${r.numero} aberto. Vamos responder por aqui, e-mail e WhatsApp.`); } catch (err) { avisar((err as Error).message, 'erro'); }
        }}>
          <div className="text-[14px] font-medium">Abrir um chamado</div>
          <input className="campo" placeholder="Assunto" required value={novo.assunto} onChange={(e) => setNovo({ ...novo, assunto: e.target.value })} />
          <textarea className="campo min-h-[90px]" placeholder="Conte o que aconteceu (tela, horário, o que esperava)" required value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} />
          <div className="flex items-center justify-between"><label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" className="accent-wide" checked={novo.urgente} onChange={(e) => setNovo({ ...novo, urgente: e.target.checked })} /> Urgente (sistema parado)</label><button className="btn-principal">Enviar</button></div>
        </form>
        {d.chamados.map((c: L) => (
          <Link key={c.id} to={`/portal/chamado/${c.token}`} className="flex items-center gap-3 border-b border-linha py-2.5 text-[14px] last:border-0 hover:underline">
            <span className="valor text-suave">#{c.numero}</span><span className="flex-1">{c.titulo}</span><Selo grupo="chamado" v={c.status} pequeno />
          </Link>
        ))}
      </Cartao>

      {d.contato.financeiro && d.cobrancas.length > 0 && (
        <Cartao titulo="Faturas" icone={<Wallet size={18} />}>
          {d.cobrancas.map((b: L) => (
            <div key={b.id} className="flex flex-wrap items-center gap-3 border-b border-linha py-2.5 text-[14px] last:border-0">
              <span className="flex-1">{b.descricao}</span><span className="valor">{reais(b.valor_centavos)}</span><span className="text-[13px] text-apoio">{data(b.vencimento)}</span><Selo grupo="cobranca" v={b.status} pequeno />
              {b.link_pagamento && b.status !== 'paga' && <a className="btn-principal px-3 py-1.5 text-[13px]" href={b.link_pagamento} target="_blank" rel="noreferrer">Pagar</a>}
              {b.nfse_url && <a className="btn-leve px-3 py-1.5 text-[13px]" href={b.nfse_url} target="_blank" rel="noreferrer">Nota fiscal</a>}
            </div>
          ))}
        </Cartao>
      )}

      {d.contratos.length > 0 && (
        <Cartao titulo="Contratos" icone={<FileSignature size={18} />}>
          {d.contratos.map((c: L) => (
            <Link key={c.id} to={`/portal/contrato/${c.token}`} className="flex items-center gap-3 border-b border-linha py-2.5 text-[14px] last:border-0 hover:underline"><span className="flex-1">#{c.numero} {c.titulo}</span><Selo grupo="contrato" v={c.status} pequeno /></Link>
          ))}
        </Cartao>
      )}
    </Moldura>
  );
}

function Pedido({ p }: { p: L }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [enviando, setEnviando] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-linha py-3 last:border-0">
      <div className="flex-1"><div className="text-[14px] font-medium">{p.descricao}</div><div className="text-[12.5px] text-apoio">{p.prazo ? `até ${data(p.prazo)} · ` : ''}{p.arquivos} arquivo(s) enviado(s)</div></div>
      <label className="btn-leve cursor-pointer"><Upload size={15} />{enviando ? 'Enviando…' : 'Enviar arquivos'}
        <input type="file" multiple hidden accept="image/*,video/*" onChange={async (e) => {
          const fs = Array.from(e.target.files ?? []); if (!fs.length) return;
          setEnviando(true);
          try { for (const f of fs) await apiPortal(`/portal/pedidos/${p.id}/arquivo`, { body: await lerArquivo(f) }); qc.invalidateQueries({ queryKey: ['portal'] }); avisar('Recebido, obrigado!'); }
          catch (err) { avisar((err as Error).message, 'erro'); } finally { setEnviando(false); }
        }} />
      </label>
    </div>
  );
}

// ------------------------------------------------------------------ aprovação do mês (link único)

function AprovarPlano() {
  const { token } = useParams();
  const qc = useQueryClient();
  const avisar = useAviso();
  const q = useQuery({ queryKey: ['plano', token], queryFn: () => api<L>(`/publico/plano/${token}`) });
  const [nome, setNome] = useState(() => localStorage.getItem('hub.nome') ?? '');
  const [coment, setComent] = useState('');
  if (q.isError) return <Moldura><div className="bloco p-8 text-center">Link inválido ou expirado.</div></Moldura>;
  if (!q.data) return <Moldura><div className="text-apoio">Carregando…</div></Moldura>;
  const p = q.data;
  const decidirPlano = async (acao: 'aprovado' | 'ajustes') => {
    if (acao === 'ajustes' && !coment.trim()) return avisar('Escreva o que quer ajustar.', 'erro');
    try { await api(`/publico/plano/${token}/decidir`, { body: { acao, comentario: coment || null, nome: nome || null } }); setComent(''); qc.invalidateQueries({ queryKey: ['plano'] }); avisar(acao === 'aprovado' ? 'Planejamento aprovado. Obrigado!' : 'Ajustes enviados para a Wide.'); } catch (e) { avisar((e as Error).message, 'erro'); }
  };
  const decidirPost = async (id: string, acao: 'aprovado' | 'ajuste', comentario?: string) => {
    try { await api(`/publico/plano/${token}/post/${id}`, { body: { acao, comentario: comentario ?? null, nome: nome || null } }); qc.invalidateQueries({ queryKey: ['plano'] }); avisar(acao === 'aprovado' ? 'Aprovado ✅' : 'Ajuste enviado ✏️'); } catch (e) { avisar((e as Error).message, 'erro'); }
  };
  const artes = p.posts.filter((x: L) => ['aprovacao', 'ajuste', 'aprovado', 'agendado', 'publicado'].includes(x.status) && (x.artes?.length || x.link_aprovacao));
  const pendentes = artes.filter((x: L) => ['aprovacao', 'ajuste'].includes(x.status)).length;
  return (
    <Moldura cor={p.cor} titulo={`Conteúdo de ${p.mes_nome}`} sub={p.cliente}>
      <label className="mb-4 block max-w-xs"><span className="rotulo">Seu nome</span><input className="campo" value={nome} onChange={(e) => { setNome(e.target.value); try { localStorage.setItem('hub.nome', e.target.value); } catch { /* */ } }} /></label>

      {artes.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-1 text-[20px] font-semibold">Artes para aprovar {pendentes > 0 && <span className="text-wide">({pendentes})</span>}</h2>
          <p className="mb-4 text-apoio">Aprove ou peça ajuste em cada uma.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {artes.map((x: L) => <ArtePost key={x.id} x={x} decidir={decidirPost} />)}
          </div>
        </section>
      )}

      <section className="bloco p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-[20px] font-semibold">Planejamento do mês</h2>
          <Selo grupo="plano" v={p.status} />
        </div>
        {p.temas?.length > 0 && <p className="mb-3 text-[14px] text-apoio">Temas: {p.temas.join(' · ')}{p.frequencia ? ` · ${p.frequencia}` : ''}</p>}
        <div className="divide-y divide-linha">
          {p.posts.map((x: L) => (
            <div key={x.id} className="flex flex-wrap items-start gap-3 py-2.5 text-[14px]">
              <span className="w-20 shrink-0 text-apoio">{diaSemana(x.data)} {data(x.data).slice(0, 5)}</span>
              <div className="min-w-[200px] flex-1"><div className="font-medium">{x.titulo}</div>{x.roteiro && <div className="whitespace-pre-wrap text-[13px] text-apoio">{x.roteiro}</div>}</div>
              {x.tema && x.tema !== x.titulo && <span className="rounded-full bg-papel px-2 py-0.5 text-[12px]">{x.tema}</span>}
              <span className="text-[12px] text-apoio">{rotulo('formato', x.formato)}</span>
              {x.precisa_equipe && <span className="rounded-full bg-alerta-claro px-2 py-0.5 text-[12px] text-alerta">precisa da equipe</span>}
            </div>
          ))}
        </div>
        {p.status !== 'aprovado' ? (
          <div className="mt-5 space-y-2 border-t border-linha pt-4">
            <textarea className="campo" placeholder="Algum ajuste no planejamento? (opcional para aprovar)" value={coment} onChange={(e) => setComent(e.target.value)} />
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn-leve" onClick={() => decidirPlano('ajustes')}><Pencil size={15} /> Pedir ajustes</button>
              <button className="btn-principal" onClick={() => decidirPlano('aprovado')}><Check size={15} /> Aprovar planejamento</button>
            </div>
          </div>
        ) : <p className="mt-4 flex items-center gap-2 text-ok"><CheckCircle2 size={17} /> Planejamento aprovado. Obrigado!</p>}
      </section>
    </Moldura>
  );
}

function ArtePost({ x, decidir }: { x: L; decidir: (id: string, a: 'aprovado' | 'ajuste', c?: string) => void }) {
  const [ajuste, setAjuste] = useState<string | null>(null);
  return (
    <div className="bloco overflow-hidden">
      <div className="flex snap-x gap-1 overflow-x-auto bg-black/5 rolagem">
        {(x.artes ?? []).map((u: string) => /\.(mp4|mov|webm)(\?|$)/i.test(u) ? <video key={u} src={u} controls className="max-h-[420px] w-full snap-center object-contain" /> : <img key={u} src={u} alt="" className="max-h-[420px] w-full snap-center object-contain" />)}
        {!x.artes?.length && x.link_aprovacao && <a href={x.link_aprovacao} target="_blank" rel="noreferrer" className="flex w-full items-center justify-center gap-1 p-10 text-[14px] underline">Ver arte <ExternalLink size={14} /></a>}
      </div>
      <div className="p-4">
        <div className="flex items-center justify-between gap-2"><span className="font-medium">{x.titulo}</span><Selo grupo="post" v={x.status} pequeno /></div>
        <div className="text-[12.5px] text-apoio">{diaSemana(x.data)} {data(x.data)}{x.hora ? ` · ${x.hora}` : ''}</div>
        {x.legenda && <p className="mt-2 whitespace-pre-wrap text-[13.5px]">{x.legenda}</p>}
        {x.comentario_cliente && x.status === 'ajuste' && <p className="mt-2 rounded-lg bg-alerta-claro px-3 py-2 text-[13px] text-alerta">Seu pedido: "{x.comentario_cliente}" — a Wide está ajustando.</p>}
        {x.status === 'aprovacao' && (ajuste === null ? (
          <div className="mt-3 flex gap-2"><button className="btn-leve flex-1" onClick={() => setAjuste('')}><Pencil size={14} /> Ajustar</button><button className="btn-principal flex-1" onClick={() => decidir(x.id, 'aprovado')}><Check size={14} /> Aprovar</button></div>
        ) : (
          <div className="mt-3 space-y-2"><textarea className="campo" autoFocus placeholder="O que mudar?" value={ajuste} onChange={(e) => setAjuste(e.target.value)} /><div className="flex gap-2"><button className="btn-fantasma" onClick={() => setAjuste(null)}>Cancelar</button><button className="btn-principal ml-auto" disabled={!ajuste.trim()} onClick={() => { decidir(x.id, 'ajuste', ajuste); setAjuste(null); }}>Enviar ajuste</button></div></div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ contrato

function AssinarContrato() {
  const { token } = useParams();
  const qc = useQueryClient();
  const avisar = useAviso();
  const q = useQuery({ queryKey: ['contrato-pub', token], queryFn: () => api<L>(`/publico/contrato/${token}`) });
  const [d, setD] = useState({ nome: '', documento: '', email: '', telefone: '', codigo: '', aceite: false });
  const [enviado, setEnviado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  if (q.isError) return <Moldura><div className="bloco p-8 text-center">Contrato não encontrado.</div></Moldura>;
  if (!q.data) return <Moldura><div className="text-apoio">Carregando…</div></Moldura>;
  const c = q.data;
  return (
    <Moldura titulo={`Contrato nº ${c.numero}`} sub={`${c.titulo} · ${c.cliente}`}>
      {c.corpo && <article className="bloco mb-5 whitespace-pre-wrap p-6 font-serif text-[15px] leading-relaxed">{c.corpo}</article>}
      {c.status === 'ativo' || c.assinatura_cliente ? (
        <div className="bloco flex items-start gap-3 p-5 text-[14px]"><ShieldCheck className="text-ok" /><div><b>Assinado eletronicamente</b><br />Contratante: {c.assinatura_cliente?.nome} em {dataHora(c.assinatura_cliente?.em)}<br />Wide: {c.assinatura_wide?.nome} em {dataHora(c.assinatura_wide?.em)}<div className="mt-1 break-all font-mono text-[11px] text-suave">{c.assinatura_cliente?.hash}</div><button className="btn-leve mt-3" onClick={() => print()}>Salvar em PDF</button></div></div>
      ) : c.status !== 'aguardando_assinatura' ? <div className="bloco p-5 text-apoio">Este contrato não está disponível para assinatura.</div> : (
        <form className="bloco space-y-3 p-5" onSubmit={async (e) => {
          e.preventDefault(); setOcupado(true);
          try {
            if (!enviado) { await api(`/publico/contrato/${token}/codigo`, { body: { email: d.email, telefone: d.telefone } }); setEnviado(true); avisar('Código enviado para o e-mail e o WhatsApp.'); }
            else { await api(`/publico/contrato/${token}/assinar`, { body: d }); qc.invalidateQueries({ queryKey: ['contrato-pub'] }); avisar('Contrato assinado. Obrigado!'); }
          } catch (err) { avisar((err as Error).message, 'erro'); } finally { setOcupado(false); }
        }}>
          <h2 className="text-[18px] font-semibold">Assinar</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input className="campo" placeholder="Nome completo" required value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} />
            <input className="campo" placeholder="CPF" required value={d.documento} onChange={(e) => setD({ ...d, documento: e.target.value })} />
            <input className="campo" type="email" placeholder="E-mail" required value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} />
            <input className="campo" placeholder="WhatsApp com DDD" required value={d.telefone} onChange={(e) => setD({ ...d, telefone: e.target.value })} />
          </div>
          {enviado && <input className="campo valor text-center text-[20px] tracking-[0.4em]" placeholder="código" maxLength={6} required value={d.codigo} onChange={(e) => setD({ ...d, codigo: e.target.value.replace(/\D/g, '') })} />}
          {enviado && <label className="flex items-start gap-2 text-[14px]"><input type="checkbox" className="mt-1 accent-wide" required checked={d.aceite} onChange={(e) => setD({ ...d, aceite: e.target.checked })} />Li e concordo com este contrato e o assino eletronicamente.</label>}
          <button className="btn-principal w-full py-3" disabled={ocupado}>{ocupado ? 'Aguarde…' : enviado ? 'Assinar contrato' : 'Receber código de assinatura'}</button>
        </form>
      )}
    </Moldura>
  );
}

// ------------------------------------------------------------------ proposta

function VerProposta() {
  const { token } = useParams();
  const qc = useQueryClient();
  const avisar = useAviso();
  const q = useQuery({ queryKey: ['proposta-pub', token], queryFn: () => api<L>(`/publico/proposta/${token}`) });
  const [coment, setComent] = useState('');
  if (q.isError) return <Moldura><div className="bloco p-8 text-center">Proposta não encontrada.</div></Moldura>;
  if (!q.data) return <Moldura><div className="text-apoio">Carregando…</div></Moldura>;
  const p = q.data;
  const responder = async (acao: string) => { try { await api(`/publico/proposta/${token}/${acao}`, { body: { comentario: coment || undefined } }); qc.invalidateQueries({ queryKey: ['proposta-pub'] }); avisar(acao === 'aceitar' ? 'Proposta aceita! A Wide vai falar com você.' : 'Resposta enviada.'); } catch (e) { avisar((e as Error).message, 'erro'); } };
  return (
    <Moldura titulo={p.titulo} sub={`Para ${p.para}${p.validade ? ` · válida até ${data(p.validade)}` : ''}`}>
      {p.tem_apresentacao && <a href={`/portal/p/${token}`} className="bloco mb-4 flex items-center gap-2 p-4 font-medium">▶ Ver a apresentação completa <ExternalLink size={14} /></a>}
      {p.video_url && <a href={p.video_url} target="_blank" rel="noreferrer" className="bloco mb-4 flex items-center gap-2 p-4 font-medium">▶ Assistir a apresentação em vídeo <ExternalLink size={14} /></a>}
      {p.conteudo && <article className="bloco mb-4 whitespace-pre-wrap p-6 text-[15px] leading-relaxed">{p.conteudo}</article>}
      <section className="bloco mb-4 p-5">
        <h2 className="mb-3 text-[18px] font-semibold">O que está incluído</h2>
        {p.itens.map((i: L, n: number) => (
          <div key={n} className="flex items-start gap-3 border-b border-linha py-2.5 last:border-0">
            <Check size={17} className="mt-0.5 text-ok" />
            <div className="flex-1"><div className="font-medium">{i.servico}</div>{i.descricao && <div className="text-[13.5px] text-apoio">{i.descricao}</div>}</div>
            {p.mostrar_preco && i.valor_centavos != null && <span className="valor">{reais(i.valor_centavos)}{i.modelo === 'mensal' ? '/mês' : ''}</span>}
          </div>
        ))}
        {p.mostrar_preco && <div className="valor mt-3 text-right text-[18px] font-semibold">Total: {reais(p.valor_total_centavos)}</div>}
      </section>
      {p.pdf_url && <a href={p.pdf_url} target="_blank" rel="noreferrer" className="btn-leve mb-4"><Paperclip size={15} /> Proposta em PDF</a>}
      {['aceita', 'recusada'].includes(p.status) ? <div className="bloco p-5 font-medium">{p.status === 'aceita' ? '✅ Proposta aceita. Obrigado!' : 'Proposta recusada.'}</div> : (
        <div className="bloco space-y-3 p-5">
          <textarea className="campo" placeholder="Algum comentário ou dúvida?" value={coment} onChange={(e) => setComent(e.target.value)} />
          <div className="flex justify-end gap-2"><button className="btn-leve" onClick={() => responder('recusar')}>Não agora</button><button className="btn-principal" onClick={() => responder('aceitar')}><Check size={15} /> Aceitar proposta</button></div>
        </div>
      )}
    </Moldura>
  );
}

// ------------------------------------------------------------------ chamado

function VerChamado() {
  const { token } = useParams();
  const qc = useQueryClient();
  const avisar = useAviso();
  const q = useQuery({ queryKey: ['chamado-pub', token], queryFn: () => api<L>(`/portal/chamado/${token}`), refetchInterval: 30_000 });
  const [texto, setTexto] = useState('');
  if (q.isError) return <Moldura><div className="bloco p-8 text-center">Chamado não encontrado.</div></Moldura>;
  if (!q.data) return <Moldura><div className="text-apoio">Carregando…</div></Moldura>;
  const c = q.data;
  return (
    <Moldura titulo={`Chamado #${c.numero}`} sub={c.titulo}>
      <div className="mb-3"><Selo grupo="chamado" v={c.status} /></div>
      <div className="bloco space-y-3 p-5">
        {c.mensagens.map((m: L, i: number) => (
          <div key={i} className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[14px] ${m.autor === 'wide' ? 'bg-tinta text-white' : 'ml-auto bg-papel'}`}>
            <div className="mb-0.5 text-[11.5px] opacity-70">{m.autor === 'wide' ? 'Wide' : m.nome ?? 'Você'} · {dataHora(m.em)}</div>
            <div className="whitespace-pre-wrap">{m.texto}</div>
          </div>
        ))}
        {c.status !== 'fechado' && (
          <form className="flex gap-2 border-t border-linha pt-4" onSubmit={async (e) => { e.preventDefault(); if (!texto.trim()) return; try { await api(`/portal/chamado/${token}/responder`, { body: { texto } }); setTexto(''); qc.invalidateQueries({ queryKey: ['chamado-pub'] }); } catch (err) { avisar((err as Error).message, 'erro'); } }}>
            <input className="campo" placeholder="Escreva aqui…" value={texto} onChange={(e) => setTexto(e.target.value)} />
            <button className="btn-principal"><MessageSquare size={15} /></button>
          </form>
        )}
      </div>
    </Moldura>
  );
}
