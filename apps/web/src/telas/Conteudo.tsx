import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Check, ChevronLeft, ChevronRight, Clock, Image as Img, Plus, Send, Upload, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, lerArquivo } from '../api';
import { Abas, BotaoAcao, Cabecalho, Carregando, col, Copiar, Crud, EditarRegistro, Formulario, Selo, useClientes } from '../componentes/base';
import { Modal, useAviso } from '../componentes/ui';
import { CAMPOS } from '../campos';
import { data, dataHora, linkPortal, mesAtual, mesNome, somarMes } from '../formato';
import { cor } from '../rotulos';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function Conteudo() {
  const [busca, setBusca] = useSearchParams();
  const [aba, setAba] = useState<'calendario' | 'material'>('calendario');
  const mes = busca.get('mes') ?? somarMes(mesAtual(), 0);
  const cliente = busca.get('cliente') ?? '';
  const set = (k: string, v: string) => { const b = new URLSearchParams(busca); if (v) b.set(k, v); else b.delete(k); setBusca(b, { replace: true }); };
  const clientes = useClientes();
  return (
    <div>
      <Cabecalho titulo="Conteúdo (planner)" sub="Planejamento do mês → aprovação da cliente → artes → aprovação → agendamento. Mostra também o que está agendado e publicado no servidor de Postagens (borda tracejada)." />
      <Abas ativa={aba} mudar={setAba} abas={[{ v: 'calendario', t: 'Calendário e aprovações' }, { v: 'material', t: 'Material da equipe dos clientes' }]} />
      {aba === 'material' ? (
        <Crud recurso="pedidos_material" titulo="Pedir material" campos={CAMPOS.pedidos_material} novoPadrao={{ status: 'pendente' }}
          colunas={[col.cliente(), col.texto('O que precisa', 'descricao'), col.data('Prazo', 'prazo'), { r: 'Arquivos', v: (l) => l.arquivos }, col.selo('Status', 'status', 'material')]}
          vazio="Peça fotos e vídeos da equipe do cliente para humanizar os posts. Eles enviam pelo portal." />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button className="btn-leve px-3" onClick={() => set('mes', somarMes(mes, -1))}><ChevronLeft size={16} /></button>
            <span className="min-w-[160px] text-center font-display text-[18px] font-semibold">{mesNome(mes)}</span>
            <button className="btn-leve px-3" onClick={() => set('mes', somarMes(mes, 1))}><ChevronRight size={16} /></button>
            <select className="campo ml-2 w-auto py-2" value={cliente} onChange={(e) => set('cliente', e.target.value)}>
              <option value="">Todos os clientes</option>
              {(clientes.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </div>
          {cliente && <PlanoDoMes clienteId={cliente} mes={mes} />}
          <Calendario mes={mes} cliente={cliente} />
        </>
      )}
    </div>
  );
}

function PlanoDoMes({ clienteId, mes }: { clienteId: string; mes: string }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [gerar, setGerar] = useState(false);
  const planos = useQuery({ queryKey: ['r', 'conteudo_planos', clienteId, mes], queryFn: () => api<L[]>(`/r/conteudo_planos?cliente_id=${clienteId}&mes=${mes}`) });
  const cli = useClientes().data?.find((c) => c.id === clienteId);
  if (!planos.data) return null;
  const p = planos.data[0];
  if (!p)
    return (
      <div className="bloco mb-4 flex flex-wrap items-center gap-3 p-4">
        <CalendarPlus size={18} className="text-apoio" />
        <span className="flex-1 text-[14px]">Ainda não há planejamento de {mesNome(mes)} para {cli?.nome}.</span>
        <button className="btn-principal" onClick={async () => { try { await api('/conteudo/planos', { body: { cliente_id: clienteId, mes, temas: cli?.marca?.pilares ?? [] } }); qc.invalidateQueries(); } catch (e) { avisar((e as Error).message, 'erro'); } }}>Criar planejamento</button>
      </div>
    );
  const link = linkPortal(`/portal/aprovar/${p.token}`);
  return (
    <div className="bloco mb-4 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <div className="flex items-center gap-2 font-semibold">Planejamento de {mesNome(mes)} <Selo grupo="plano" v={p.status} pequeno /></div>
          <div className="text-[12.5px] text-apoio">{p.posts} posts · enviar até <b className={p.status === 'rascunho' && p.enviar_ate < new Date().toISOString().slice(0, 10) ? 'text-wide' : ''}>{data(p.enviar_ate)}</b>{p.temas?.length ? ` · temas: ${p.temas.join(', ')}` : ''}</div>
          {p.comentario_cliente && <div className="mt-1 text-[13px] text-alerta">Cliente: "{p.comentario_cliente}"</div>}
        </div>
        <button className="btn-leve" onClick={() => setGerar(true)}><Plus size={15} /> Gerar posts do mês</button>
        <BotaoAcao rotulo={p.status === 'rascunho' ? 'Enviar para aprovação' : 'Reenviar'} classe="btn-principal" icone={<Send size={15} />} caminho={`/conteudo/planos/${p.id}/enviar`} confirmar="Enviar o link do planejamento para quem aprova conteúdo?" ok="Planejamento enviado." />
        <Copiar texto={link} />
        <a className="btn-leve" href={link} target="_blank" rel="noreferrer">Ver como a cliente</a>
      </div>
      <GerarPosts plano={p} aberto={gerar} fechar={() => setGerar(false)} />
    </div>
  );
}

function GerarPosts({ plano, aberto, fechar }: { plano: L; aberto: boolean; fechar: () => void }) {
  const [dias, setDias] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [hora, setHora] = useState('18:00');
  const [temas, setTemas] = useState<string>((plano.temas ?? []).join('\n'));
  const [especial, setEspecial] = useState<{ dia_semana: number; tema: string }[]>([]);
  const qc = useQueryClient();
  const avisar = useAviso();
  return (
    <Modal titulo="Gerar posts do mês" aberto={aberto} fechar={fechar}>
      <p className="mb-4 text-apoio">Cria um post em cada dia escolhido, revezando os temas. Dias que já têm post são pulados.</p>
      <div className="rotulo">Dias da semana</div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {DIAS.map((d, i) => <button key={d} type="button" onClick={() => setDias(dias.includes(i) ? dias.filter((x) => x !== i) : [...dias, i])} className={`rounded-full border px-3 py-1.5 text-[13px] ${dias.includes(i) ? 'border-tinta bg-tinta text-white' : 'border-linha'}`}>{d}</button>)}
      </div>
      <label className="mb-4 block"><span className="rotulo">Temas que se revezam (um por linha)</span><textarea className="campo min-h-[100px]" value={temas} onChange={(e) => setTemas(e.target.value)} /></label>
      <label className="mb-4 block"><span className="rotulo">Hora padrão</span><input className="campo" value={hora} onChange={(e) => setHora(e.target.value)} /></label>
      <div className="rotulo">Tema fixo por dia (ex.: quinta = Quinta Saudável)</div>
      {especial.map((e, n) => (
        <div key={n} className="mb-2 flex gap-2">
          <select className="campo w-28" value={e.dia_semana} onChange={(ev) => setEspecial(especial.map((x, k) => (k === n ? { ...x, dia_semana: Number(ev.target.value) } : x)))}>{DIAS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
          <input className="campo" value={e.tema} onChange={(ev) => setEspecial(especial.map((x, k) => (k === n ? { ...x, tema: ev.target.value } : x)))} />
        </div>
      ))}
      <button type="button" className="btn-fantasma" onClick={() => setEspecial([...especial, { dia_semana: 4, tema: '' }])}>+ Tema fixo</button>
      <div className="mt-5 flex justify-end">
        <button className="btn-principal" onClick={async () => {
          try {
            const lista = temas.split('\n').map((t) => t.trim()).filter(Boolean);
            await api(`/r/conteudo_planos/${plano.id}`, { method: 'PATCH', body: { temas: lista } });
            const r = await api<{ criados: number }>(`/conteudo/planos/${plano.id}/gerar-posts`, { body: { dias_semana: dias, hora, especiais: especial.filter((e) => e.tema) } });
            qc.invalidateQueries();
            avisar(`${r.criados} posts criados.`);
            fechar();
          } catch (e) { avisar((e as Error).message, 'erro'); }
        }}>Gerar</button>
      </div>
    </Modal>
  );
}

function Calendario({ mes, cliente }: { mes: string; cliente: string }) {
  const q = useQuery({ queryKey: ['calendario', mes, cliente], queryFn: () => api<L[]>(`/conteudo/calendario?mes=${mes}${cliente ? `&cliente_id=${cliente}` : ''}`) });
  const [post, setPost] = useState<L | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [externo, setExterno] = useState<L | null>(null);
  const dias = useMemo(() => {
    const [a, m] = mes.split('-').map(Number);
    const primeiro = new Date(Date.UTC(a, m - 1, 1)).getUTCDay();
    const total = new Date(Date.UTC(a, m, 0)).getUTCDate();
    return [...Array(primeiro).fill(null), ...Array.from({ length: total }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`)];
  }, [mes]);
  if (!q.data) return <Carregando />;
  const porDia = (d: string) => q.data.filter((p) => p.data === d);
  const prontos = q.data.filter((p) => !p.externo && ['producao', 'ajuste'].includes(p.status) && ((p.artes ?? []).length || p.link_aprovacao));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[13px]">
        {sel.length > 0 ? (
          <>
            <span className="font-medium">{sel.length} selecionado(s)</span>
            <BotaoAcao rotulo="Enviar artes para aprovação" classe="btn-principal" icone={<Send size={14} />} caminho="/conteudo/posts/enviar-aprovacao" corpo={{ ids: sel }} aoTerminar={() => setSel([])} ok="Artes enviadas para aprovação." />
            <button className="btn-fantasma" onClick={() => setSel([])}>Limpar</button>
          </>
        ) : prontos.length > 0 ? (
          <button className="btn-leve" onClick={() => setSel(prontos.map((p) => p.id))}><Check size={14} /> Selecionar {prontos.length} com arte pronta para enviar</button>
        ) : <span className="text-apoio">Clique num post para editar, subir a arte, registrar aprovação ou agendar.</span>}
        <button className="btn-leve ml-auto" onClick={() => setPost({ data: `${mes}-01`, formato: 'feed', status: 'planejado', cliente_id: cliente || null, plataformas: ['instagram'], artes: [] })}><Plus size={15} /> Novo post</button>
      </div>
      <div className="bloco overflow-hidden">
        <div className="grid grid-cols-7 border-b border-linha bg-papel text-center text-[12px] font-medium text-apoio">{DIAS.map((d) => <div key={d} className="py-2">{d}</div>)}</div>
        <div className="grid grid-cols-7">
          {dias.map((d, i) => (
            <div key={i} className={`min-h-[112px] border-b border-r border-linha/70 p-1.5 ${!d ? 'bg-papel/60' : ''}`}>
              {d && <div className={`mb-1 text-[12px] ${d === new Date().toISOString().slice(0, 10) ? 'font-bold text-wide' : 'text-suave'}`}>{Number(d.slice(8))}</div>}
              <div className="space-y-1">
                {d && porDia(d).map((p) => (
                  <div key={p.id} className="group relative">
                    <button onClick={() => (p.externo ? setExterno(p) : setPost(p))} className={`w-full rounded-md border-l-[3px] px-1.5 py-1 text-left text-[11.5px] leading-tight shadow-sm hover:bg-papel ${p.externo ? 'border-dashed bg-papel/70' : 'bg-white'}`} style={{ borderColor: p.cliente_cor }} title={p.externo ? 'Post do servidor de Postagens' : undefined}>
                      <div className="truncate font-medium">{p.titulo}</div>
                      <div className="flex items-center gap-1 truncate" style={{ color: cor('post', p.status) }}>
                        {(p.artes ?? []).length > 0 && <Img size={10} />}{p.precisa_equipe && <Users size={10} />}{p.hora && <span className="text-suave">{p.hora}</span>}
                        <span className="truncate">{STATUS_CURTO[p.status] ?? p.status}</span>{p.externo && <span className="text-suave">· {p.plataforma === 'facebook' ? 'FB' : 'IG'}</span>}
                      </div>
                    </button>
                    {!p.externo && ['producao', 'ajuste'].includes(p.status) && (
                      <input type="checkbox" className="absolute right-1 top-1 h-3.5 w-3.5 accent-wide" checked={sel.includes(p.id)} onChange={(e) => setSel(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} title="Selecionar para enviar" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <PostModal post={post} fechar={() => setPost(null)} />
      <Modal titulo={externo?.titulo ?? ''} aberto={!!externo} fechar={() => setExterno(null)} largura={640}>
        {externo && (
          <div className="text-[14px]">
            <div className="mb-3 flex flex-wrap items-center gap-2"><Selo grupo="post" v={externo.status} /><span className="text-apoio">{externo.cliente_nome} · {externo.conta} · {data(externo.data)} {externo.hora}</span></div>
            {(externo.artes ?? []).length > 0 && <div className="mb-3 flex gap-2 overflow-x-auto">{externo.artes.map((u: string) => /\.(mp4|mov|webm)/i.test(u) ? <video key={u} src={u} className="h-40 rounded-lg" controls /> : <img key={u} src={u} className="h-40 rounded-lg border border-linha" alt="" />)}</div>}
            {externo.legenda && <p className="mb-3 whitespace-pre-wrap">{externo.legenda}</p>}
            {externo.erro && <p className="mb-3 rounded-lg bg-wide-claro px-3 py-2 text-wide-escuro">{externo.erro}</p>}
            {externo.permalink && <a className="btn-leve" href={externo.permalink} target="_blank" rel="noreferrer">Ver no {externo.plataforma === 'facebook' ? 'Facebook' : 'Instagram'}</a>}
            <p className="mt-3 text-[12.5px] text-suave">Post agendado/publicado direto pelo servidor de Postagens (por exemplo, pelo Claude). Para mudar, use o Claude ou o servidor.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}

const STATUS_CURTO: Record<string, string> = { planejado: 'planejado', producao: 'produzindo', aprovacao: 'aguardando', ajuste: 'ajuste', aprovado: 'aprovado', agendado: 'agendado', publicado: 'publicado', cancelado: 'cancelado', erro: 'erro' };

function PostModal({ post, fechar }: { post: L | null; fechar: () => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [subindo, setSubindo] = useState(false);
  const hist = useQuery({ queryKey: ['historico', post?.id], queryFn: () => api<L[]>(`/conteudo/historico/${post!.id}`), enabled: !!post?.id });
  if (!post) return null;
  if (!post.id) return <EditarRegistro recurso="conteudo_posts" campos={CAMPOS.conteudo_posts} registro={post} fechar={fechar} titulo="Novo post" largura={760} />;
  const subir = async (files: FileList | null) => {
    if (!files?.length) return;
    setSubindo(true);
    try {
      const urls: string[] = [];
      for (const f of Array.from(files)) {
        const a = await lerArquivo(f);
        const r = await api<L>('/arquivos', { body: { ...a, cliente_id: post.cliente_id, publico: true } });
        urls.push(r.url);
      }
      await api(`/r/conteudo_posts/${post.id}`, { method: 'PATCH', body: { artes: [...(post.artes ?? []), ...urls], status: post.status === 'planejado' ? 'producao' : post.status } });
      qc.invalidateQueries();
      avisar('Arte enviada.');
      fechar();
    } catch (e) { avisar((e as Error).message, 'erro'); } finally { setSubindo(false); }
  };
  return (
    <Modal titulo={post.titulo} aberto fechar={fechar} largura={860}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Selo grupo="post" v={post.status} /><Selo grupo="formato" v={post.formato} pequeno />
        <span className="text-[13px] text-apoio">{post.cliente_nome} · {data(post.data)} {post.hora}</span>
      </div>
      {(post.artes ?? []).length > 0 && (
        <div className="mb-4 flex gap-2 overflow-x-auto rolagem">
          {post.artes.map((u: string) => /\.(mp4|mov|webm)(\?|$)/i.test(u) ? <video key={u} src={u} className="h-40 rounded-lg" controls /> : <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} className="h-40 rounded-lg border border-linha object-cover" alt="" /></a>)}
        </div>
      )}
      <div className="mb-5 flex flex-wrap gap-2">
        <label className="btn-leve cursor-pointer"><Upload size={15} />{subindo ? 'Enviando…' : 'Subir arte'}<input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => subir(e.target.files)} /></label>
        {['producao', 'ajuste'].includes(post.status) && <BotaoAcao rotulo="Enviar para aprovação" classe="btn-principal" icone={<Send size={14} />} caminho="/conteudo/posts/enviar-aprovacao" corpo={{ ids: [post.id] }} aoTerminar={fechar} ok="Enviado para aprovação." />}
        {['aprovacao', 'ajuste'].includes(post.status) && <BotaoAcao rotulo="Cliente aprovou (WhatsApp)" caminho={`/conteudo/posts/${post.id}/decidir`} corpo={{ acao: 'aprovado' }} aoTerminar={fechar} ok="Aprovação registrada." />}
        {post.status === 'aprovacao' && <button className="btn-leve" onClick={async () => { const c = prompt('O que a cliente pediu para ajustar?'); if (c) { await api(`/conteudo/posts/${post.id}/decidir`, { body: { acao: 'ajuste', comentario: c } }); qc.invalidateQueries(); fechar(); } }}>Registrar ajuste</button>}
        {post.status === 'aprovado' && <BotaoAcao rotulo="Agendar no Instagram" classe="btn-principal" icone={<Clock size={14} />} caminho={`/conteudo/posts/${post.id}/agendar`} confirmar={`Agendar para ${data(post.data)} ${post.hora ?? '18:00'} pelo servidor de Postagens?`} aoTerminar={fechar} ok="Post agendado." />}
        {post.status === 'agendado' && <BotaoAcao rotulo="Marcar como publicado" caminho={`/r/conteudo_posts/${post.id}`} corpo={{ status: 'publicado', publicado_em: new Date().toISOString() }} metodo="PATCH" aoTerminar={fechar} />}
      </div>
      {post.comentario_cliente && <div className="mb-4 rounded-xl bg-alerta-claro px-3.5 py-2.5 text-[14px] text-alerta">Cliente: "{post.comentario_cliente}"</div>}
      <Formulario campos={CAMPOS.conteudo_posts} inicial={post}
        salvar={async (d) => { await api(`/r/conteudo_posts/${post.id}`, { method: 'PATCH', body: d }); qc.invalidateQueries(); avisar('Salvo.'); fechar(); }}
        excluir={async () => { await api(`/r/conteudo_posts/${post.id}`, { method: 'DELETE' }); qc.invalidateQueries(); fechar(); }} />
      {!!hist.data?.length && (
        <div className="mt-5 border-t border-linha pt-4">
          <div className="rotulo">Histórico de aprovação</div>
          {hist.data.map((h) => <div key={h.id} className="text-[13px] text-apoio">{dataHora(h.em)} · {h.autor}: {h.acao}{h.comentario ? ` — "${h.comentario}"` : ''}</div>)}
        </div>
      )}
    </Modal>
  );
}
