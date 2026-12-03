import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ExternalLink, Heart, Link2, MessageCircle, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { Abas, BotaoAcao, Cabecalho, Carregando, Copiar, EtiquetaCliente, Numero, useClientes } from '../componentes/base';
import { Modal, useAviso } from '../componentes/ui';
import { data, dataHora, quando } from '../formato';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;
const num = (n?: number | null) => (n == null ? '—' : Number(n).toLocaleString('pt-BR'));
const pct = (n?: number | null) => (n == null ? '—' : `${(Number(n) * 100).toFixed(1).replace('.', ',')}%`);
const reaisN = (n?: number | null) => (n == null ? '—' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const delta = (a?: number | null, b?: number | null) => {
  if (a == null || b == null) return null;
  const d = a - b;
  return <span className={d > 0 ? 'text-ok' : d < 0 ? 'text-wide' : 'text-suave'}>{d > 0 ? '+' : ''}{d.toLocaleString('pt-BR')}</span>;
};

export function Redes() {
  const [aba, setAba] = useState<'desempenho' | 'anuncios' | 'conexoes'>('desempenho');
  return (
    <div>
      <Cabecalho
        titulo="Redes sociais"
        sub="Instagram e Facebook de todos os clientes: desempenho, anúncios e contas conectadas ao servidor de Postagens."
        acoes={<BotaoAcao rotulo="Atualizar métricas agora" icone={<RefreshCw size={15} />} caminho="/social/atualizar" ok="Métricas atualizadas." />}
      />
      <Abas ativa={aba} mudar={setAba} abas={[{ v: 'desempenho', t: 'Desempenho' }, { v: 'anuncios', t: 'Anúncios' }, { v: 'conexoes', t: 'Conexões' }]} />
      {aba === 'desempenho' && <Desempenho />}
      {aba === 'anuncios' && <Anuncios />}
      {aba === 'conexoes' && <Conexoes />}
    </div>
  );
}

export function Desempenho({ clienteId }: { clienteId?: string }) {
  const q = useQuery({ queryKey: ['social', 'desempenho', clienteId], queryFn: () => api<L[]>(`/social/desempenho${clienteId ? `?cliente_id=${clienteId}` : ''}`) });
  const [conta, setConta] = useState<L | null>(null);
  if (!q.data) return <Carregando />;
  const contas = q.data.filter((x) => x.plataforma !== 'anuncios').sort((a, b) => (a.cliente_nome ?? 'zz').localeCompare(b.cliente_nome ?? 'zz') || a.plataforma.localeCompare(b.plataforma));
  if (!contas.length) return <div className="bloco p-8 text-center text-apoio">Ainda sem métricas. Clique em "Atualizar métricas agora" (o Hub também atualiza sozinho todo dia às 7h).</div>;
  const ig = contas.filter((c) => c.plataforma === 'instagram');
  return (
    <div>
      {!clienteId && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Numero rotulo="Contas acompanhadas" valor={contas.length} sub={`${ig.length} Instagram · ${contas.length - ig.length} Facebook`} />
          <Numero rotulo="Seguidores no Instagram" valor={num(ig.reduce((a, c) => a + (c.seguidores ?? 0), 0))} />
          <Numero rotulo="Alcance 28 dias (IG)" valor={num(ig.reduce((a, c) => a + (c.alcance_28 ?? 0), 0))} />
          <Numero rotulo="Com erro de leitura" valor={contas.filter((c) => c.erro).length} destaque={contas.some((c) => c.erro) ? 'ruim' : undefined} />
        </div>
      )}
      <div className="bloco overflow-x-auto">
        <table className="w-full text-[14px]">
          <thead><tr className="border-b border-linha text-left text-[12.5px] text-apoio">{['Cliente', 'Conta', 'Seguidores', '7 dias', '28 dias', 'Alcance 28d', 'Visitas 28d', 'Interações 28d', 'Engajamento', 'Atualizado'].map((h, i) => <th key={h} className={`px-4 py-2.5 font-medium ${i > 1 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>
            {contas.map((c) => (
              <tr key={c.id} className="cursor-pointer border-b border-linha/70 last:border-0 hover:bg-papel" onClick={() => setConta(c)}>
                <td className="px-4 py-2.5"><EtiquetaCliente nome={c.cliente_nome ?? `(${c.empresa_slug})`} cor={c.cliente_cor} /></td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    {c.dados?.foto ? <img src={c.dados.foto} className="h-7 w-7 rounded-full" alt="" /> : <span className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold text-white ${c.plataforma === 'instagram' ? 'bg-[#C13584]' : 'bg-[#1877F2]'}`}>{c.plataforma === 'instagram' ? 'IG' : 'f'}</span>}
                    <span className="truncate">{c.nome}</span>
                    {c.erro && <span title={c.erro}><AlertTriangle size={14} className="text-wide" /></span>}
                  </div>
                </td>
                <td className="valor px-4 py-2.5 text-right">{num(c.seguidores)}</td>
                <td className="valor px-4 py-2.5 text-right">{delta(c.seguidores, c.seguidores_7d) ?? '—'}</td>
                <td className="valor px-4 py-2.5 text-right">{delta(c.seguidores, c.seguidores_28d) ?? '—'}</td>
                <td className="valor px-4 py-2.5 text-right">{num(c.alcance_28)}</td>
                <td className="valor px-4 py-2.5 text-right">{num(c.visitas_perfil_28)}</td>
                <td className="valor px-4 py-2.5 text-right">{num(c.interacoes_28)}</td>
                <td className="valor px-4 py-2.5 text-right">{pct(c.engajamento_medio)}</td>
                <td className="px-4 py-2.5 text-right text-[12px] text-suave">{quando(c.atualizado_em)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[12.5px] text-suave">Engajamento = interações ÷ alcance, na média dos últimos posts. A variação de seguidores aparece depois de alguns dias de leitura.</p>
      <DetalheConta conta={conta} fechar={() => setConta(null)} />
    </div>
  );
}

function DetalheConta({ conta, fechar }: { conta: L | null; fechar: () => void }) {
  const h = useQuery({ queryKey: ['social', 'hist', conta?.plataforma, conta?.conta_externa], queryFn: () => api<L[]>(`/social/historico?plataforma=${conta!.plataforma}&conta=${conta!.conta_externa}`), enabled: !!conta });
  if (!conta) return null;
  const posts: L[] = conta.dados?.posts ?? [];
  const serie = (h.data ?? []).filter((x) => x.seguidores != null);
  const max = Math.max(1, ...serie.map((x) => x.seguidores));
  const min = Math.min(...serie.map((x) => x.seguidores), max);
  return (
    <Modal titulo={`${conta.nome} · ${conta.cliente_nome ?? conta.empresa_slug}`} aberto fechar={fechar} largura={980}>
      {conta.erro && <div className="mb-4 rounded-xl bg-wide-claro px-3.5 py-2.5 text-[13.5px] text-wide-escuro">Última leitura com erro: {conta.erro}</div>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Numero rotulo="Seguidores" valor={num(conta.seguidores)} />
        <Numero rotulo="Alcance 28d" valor={num(conta.alcance_28)} />
        <Numero rotulo="Visitas 28d" valor={num(conta.visitas_perfil_28)} />
        <Numero rotulo="Interações 28d" valor={num(conta.interacoes_28)} />
        <Numero rotulo="Engajamento" valor={pct(conta.engajamento_medio)} />
      </div>
      {serie.length > 1 && (
        <div className="mb-5">
          <div className="rotulo">Seguidores por dia</div>
          <div className="flex h-24 items-end gap-0.5 rounded-xl bg-papel p-2">
            {serie.map((x) => <div key={x.data} title={`${data(x.data)}: ${num(x.seguidores)}`} className="flex-1 rounded-t bg-wide/80" style={{ height: `${max === min ? 60 : 15 + ((x.seguidores - min) / (max - min)) * 85}%` }} />)}
          </div>
        </div>
      )}
      <div className="rotulo">Últimos posts</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {posts.map((p) => (
          <a key={p.id} href={p.link} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl border border-linha hover:border-tinta/30">
            {p.imagem ? <img src={p.imagem} alt="" className="aspect-square w-full object-cover" /> : <div className="grid aspect-square place-items-center bg-papel text-[12px] text-suave">{p.tipo}</div>}
            <div className="p-2 text-[12px]">
              <div className="mb-1 line-clamp-2 text-apoio">{p.legenda || '—'}</div>
              <div className="flex flex-wrap gap-x-2 text-tinta">
                {p.curtidas != null && <span className="flex items-center gap-0.5"><Heart size={11} />{num(p.curtidas)}</span>}
                {p.comentarios != null && <span className="flex items-center gap-0.5"><MessageCircle size={11} />{num(p.comentarios)}</span>}
                {p.alcance != null && <span>alc. {num(p.alcance)}</span>}
                {p.salvos != null && <span>salv. {num(p.salvos)}</span>}
                {p.visualizacoes != null && <span>vis. {num(p.visualizacoes)}</span>}
              </div>
              <div className="mt-0.5 text-suave">{p.em ? data(p.em) : ''}</div>
            </div>
          </a>
        ))}
      </div>
    </Modal>
  );
}

export function Anuncios({ clienteId }: { clienteId?: string }) {
  const q = useQuery({ queryKey: ['social', 'desempenho', clienteId], queryFn: () => api<L[]>(`/social/desempenho${clienteId ? `?cliente_id=${clienteId}` : ''}`) });
  if (!q.data) return <Carregando />;
  const ads = q.data.filter((x) => x.plataforma === 'anuncios');
  if (!ads.length)
    return (
      <div className="bloco p-6 text-[14px] text-apoio">
        Para ver os anúncios: (1) coloque um token da Meta com permissão <b>ads_read</b> em Configurações › Meta Ads e (2) preencha a <b>conta de anúncios</b> (act_…) no cadastro de cada cliente. Depois clique em "Atualizar métricas agora".
      </div>
    );
  return (
    <div className="space-y-4">
      {ads.map((a) => (
        <div key={a.id} className="bloco p-4">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <EtiquetaCliente nome={a.cliente_nome} cor={a.cliente_cor} />
            <span className="text-apoio">{a.nome} · {a.conta_externa}</span>
            {a.erro && <span className="text-[12.5px] text-wide">{a.erro}</span>}
            <span className="ml-auto text-[12px] text-suave">últimos 30 dias · {quando(a.atualizado_em)}</span>
          </div>
          <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Numero rotulo="Investido" valor={reaisN(a.dados?.gasto_30d)} />
            <Numero rotulo="Resultados" valor={num(a.dados?.resultados_30d)} sub="leads, conversas e compras" />
            <Numero rotulo="Custo por resultado" valor={reaisN(a.dados?.custo_resultado)} />
            <Numero rotulo="Alcance" valor={num(a.alcance_28)} />
          </div>
          {(a.dados?.campanhas ?? []).length > 0 && (
            <table className="w-full text-[13.5px]">
              <thead><tr className="border-b border-linha text-left text-[12px] text-apoio">{['Campanha', 'Investido', 'Impressões', 'Cliques', 'CTR', 'Resultados', 'Custo/res.'].map((h, i) => <th key={h} className={`py-2 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
              <tbody>
                {a.dados.campanhas.map((c: L) => (
                  <tr key={c.id} className="border-b border-linha/60 last:border-0">
                    <td className="py-2">{c.nome}</td><td className="valor py-2 text-right">{reaisN(c.gasto)}</td><td className="valor py-2 text-right">{num(c.impressoes)}</td>
                    <td className="valor py-2 text-right">{num(c.cliques)}</td><td className="valor py-2 text-right">{c.ctr ? `${c.ctr.toFixed(2).replace('.', ',')}%` : '—'}</td>
                    <td className="valor py-2 text-right">{num(c.resultados)}</td><td className="valor py-2 text-right">{c.resultados ? reaisN(c.gasto / c.resultados) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  );
}

export function Conexoes({ clienteId }: { clienteId?: string }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const clientes = useClientes();
  const q = useQuery({ queryKey: ['social', 'conexoes'], queryFn: () => api<L>('/social/conexoes') });
  const [link, setLink] = useState<{ empresa: string; url: string } | null>(null);
  if (!q.data) return <Carregando />;
  if (!q.data.disponivel) return <div className="bloco p-6 text-apoio">O Hub ainda não está ligado ao servidor de Postagens nesta instalação.</div>;
  const empresas: L[] = clienteId ? q.data.empresas.filter((e: L) => e.cliente?.id === clienteId) : q.data.empresas;
  const gerar = async (slug: string, nome: string) => {
    try { const r = await api<{ url: string }>('/social/link-conexao', { body: { slug, horas: 72 } }); setLink({ empresa: nome, url: r.url }); } catch (e) { avisar((e as Error).message, 'erro'); }
  };
  return (
    <div>
      <div className="grid gap-3 md:grid-cols-2">
        {empresas.map((e) => {
          const ig = e.contas.filter((c: L) => c.plataforma === 'instagram');
          const fb = e.contas.filter((c: L) => c.plataforma === 'facebook');
          return (
            <div key={e.id} className="bloco p-4">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <div className="font-display text-[16.5px] font-semibold">{e.nome}</div>
                  <div className="text-[12px] text-suave">slug: {e.slug}</div>
                </div>
                {!clienteId && (
                  <select className="rounded-lg border border-linha bg-white px-2 py-1 text-[12.5px]" value={e.cliente?.id ?? ''} onChange={async (ev) => { await api('/social/vincular', { body: { slug: e.slug, cliente_id: ev.target.value || null } }); qc.invalidateQueries(); avisar('Vínculo salvo.'); }}>
                    <option value="">— sem cliente no Hub —</option>
                    {(clientes.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </select>
                )}
              </div>
              <div className="space-y-1 text-[13.5px]">
                {[...ig, ...fb].map((c: L) => (
                  <div key={c.id} className="flex items-center gap-2">
                    <span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold text-white ${c.plataforma === 'instagram' ? 'bg-[#C13584]' : 'bg-[#1877F2]'}`}>{c.plataforma === 'instagram' ? 'IG' : 'f'}</span>
                    <span className="flex-1 truncate">{c.nome}</span>
                    <span className={`text-[12px] ${c.ativa ? 'text-ok' : 'text-wide'}`}>{c.ativa ? 'conectada' : 'desativada'}</span>
                    <span className="text-[11.5px] text-suave">{data(c.atualizado_em)}</span>
                  </div>
                ))}
                {!ig.length && <div className="text-[13px] text-alerta">Sem Instagram conectado</div>}
                {!fb.length && <div className="text-[13px] text-alerta">Sem Página do Facebook conectada</div>}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-linha pt-3 text-[12.5px] text-apoio">
                <span>{e.posts.agendados ?? 0} agendado(s) · {e.posts.publicados ?? 0} publicado(s){Number(e.posts.erros) ? <b className="text-wide"> · {e.posts.erros} com erro</b> : ''}</span>
                {e.posts.ultimo && <span>· último {dataHora(e.posts.ultimo)}</span>}
                <button className="btn-leve ml-auto px-3 py-1.5 text-[13px]" onClick={() => gerar(e.slug, e.nome)}><Link2 size={14} /> {e.contas.length ? 'Reconectar' : 'Link de conexão'}</button>
              </div>
            </div>
          );
        })}
      </div>
      {!clienteId && q.data.clientesSemEmpresa.length > 0 && (
        <div className="bloco mt-4 p-4">
          <h3 className="mb-2 font-semibold">Clientes sem conta no servidor de Postagens</h3>
          {q.data.clientesSemEmpresa.map((c: L) => <CriarEmpresa key={c.id} c={c} />)}
        </div>
      )}
      <Modal titulo={`Link de conexão — ${link?.empresa}`} aberto={!!link} fechar={() => setLink(null)}>
        <p className="mb-3 text-apoio">Mande para quem é dono (ou admin) da Página do Facebook e do Instagram. Vale por 72 horas.</p>
        <div className="mb-3 break-all rounded-xl bg-papel p-3 font-mono text-[12.5px]">{link?.url}</div>
        <div className="flex gap-2"><Copiar texto={link?.url ?? ''} /><a className="btn-leve" href={link?.url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Abrir</a></div>
      </Modal>
    </div>
  );
}

function CriarEmpresa({ c }: { c: L }) {
  const [slug, setSlug] = useState(c.nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30));
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-linha py-2 last:border-0">
      <EtiquetaCliente nome={c.nome} cor={c.cor} />
      <input className="campo ml-auto w-44 py-1.5 text-[13px]" value={slug} onChange={(e) => setSlug(e.target.value)} />
      <BotaoAcao rotulo="Criar no servidor" caminho="/social/criar-empresa" corpo={{ cliente_id: c.id, slug }} classe="btn-leve px-3 py-1.5 text-[13px]" ok="Criado. Agora gere o link de conexão." />
    </div>
  );
}
