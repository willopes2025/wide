import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, AtSign as Instagram, ExternalLink, FileText } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { Abas, Cabecalho, Carregando, col, Crud, EtiquetaCliente, Formulario, Numero, Selo } from '../componentes/base';
import { useAviso } from '../componentes/ui';
import { CAMPOS } from '../campos';
import { data, documento, horas, mesAtual, quando, reais, telefone } from '../formato';
import { BuscarReceita, CAMPOS_CLIENTE } from './Clientes';
import { CofreLista } from './Cofre';
import { CobrancaAcoes } from './Financeiro';
import { StatusNoAr } from './Implantacoes';
import { Anuncios, Conexoes, Desempenho } from './Redes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;
type Aba = 'resumo' | 'cadastro' | 'marca' | 'contatos' | 'contratos' | 'implantacoes' | 'conteudo' | 'redes' | 'trafego' | 'suporte' | 'financeiro' | 'acessos';

export function ClienteFicha() {
  const { id } = useParams();
  const [aba, setAba] = useState<Aba>('resumo');
  const q = useQuery({ queryKey: ['ficha', id], queryFn: () => api<L>(`/clientes/${id}/ficha`) });
  if (!q.data) return <Carregando />;
  const f = q.data;
  const c = f.cliente;
  return (
    <div>
      <Link to="/clientes" className="mb-3 inline-flex items-center gap-1 text-[13.5px] text-apoio hover:text-tinta"><ArrowLeft size={15} /> Clientes</Link>
      <Cabecalho
        titulo={c.nome}
        sub={
          <span className="flex flex-wrap items-center gap-3">
            <span className="h-3 w-3 rounded-full" style={{ background: c.cor }} />
            <Selo grupo="tipoCliente" v={c.tipo} pequeno />
            <Selo grupo="cliente" v={c.status} pequeno />
            {c.cnpj && <span className="valor text-[13px]">{documento(c.cnpj)}</span>}
            {c.instagram && <a className="flex items-center gap-1 text-[13px] hover:underline" href={`https://instagram.com/${c.instagram.replace('@', '')}`} target="_blank" rel="noreferrer"><Instagram size={14} />{c.instagram}</a>}
          </span>
        }
        acoes={<a className="btn-leve" href={`/relatorio/${c.id}?mes=${mesAtual()}`} target="_blank" rel="noreferrer"><FileText size={15} /> Relatório do mês</a>}
      />
      <Abas
        ativa={aba}
        mudar={setAba}
        abas={[
          { v: 'resumo', t: 'Resumo' },
          { v: 'cadastro', t: 'Cadastro' },
          { v: 'marca', t: 'Marca' },
          { v: 'contatos', t: 'Contatos', n: 0 },
          { v: 'contratos', t: 'Contratos' },
          { v: 'implantacoes', t: 'Implantações' },
          { v: 'conteudo', t: 'Conteúdo', n: f.posts.filter((p: L) => ['aprovacao', 'ajuste'].includes(p.status)).length },
          { v: 'redes', t: 'Redes sociais' },
          { v: 'trafego', t: 'Tráfego' },
          { v: 'suporte', t: 'Suporte', n: f.chamados.filter((x: L) => ['aberto', 'andamento'].includes(x.status)).length },
          { v: 'financeiro', t: 'Financeiro', n: f.cobrancas.filter((x: L) => x.status === 'atrasada').length },
          { v: 'acessos', t: 'Acessos' },
        ]}
      />
      {aba === 'resumo' && <Resumo f={f} irPara={setAba} />}
      {aba === 'cadastro' && <Cadastro c={c} />}
      {aba === 'marca' && <Marca c={c} />}
      {aba === 'contatos' && (
        <Crud recurso="contatos" titulo="Novo contato" filtros={{ cliente_id: c.id }} campos={CAMPOS.contatos} novoPadrao={{ aprova_conteudo: false, financeiro: false, acesso_portal: true }}
          colunas={[col.texto('Nome', 'nome'), col.texto('Cargo', 'cargo'), { r: 'WhatsApp', v: (l) => telefone(l.telefone) || '—' }, col.texto('E-mail', 'email'),
            { r: 'Papéis', v: (l) => [l.aprova_conteudo && 'aprova conteúdo', l.financeiro && 'faturas', l.acesso_portal && 'portal', l.envia_material && 'material'].filter(Boolean).join(' · ') || '—' }]}
          vazio="Cadastre quem aprova conteúdo, quem recebe as faturas e quem acessa o portal." />
      )}
      {aba === 'contratos' && <ListaSimples itens={f.contratos} vazio="Nenhum contrato." novo={`/contratos?novo=${c.id}`} render={(x) => (
        <Link to={`/contratos/${x.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-papel">
          <span className="valor text-suave">#{x.numero}</span><span className="flex-1">{x.titulo}</span>
          {x.valor_mensal_centavos && <span className="valor text-[13px]">{reais(x.valor_mensal_centavos)}/mês</span>}
          <Selo grupo="contrato" v={x.status} pequeno />
        </Link>
      )} />}
      {aba === 'implantacoes' && <ListaSimples itens={f.projetos} vazio="Nenhuma implantação." render={(x) => {
        const tot = Number(x.etapas_total) + (x.modulos?.length ?? 0);
        const feito = Number(x.etapas_feitas) + (x.modulos ?? []).filter((m: L) => m.status === 'pronto').length;
        return (
          <Link to={`/implantacoes/${x.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-papel">
            <span className="flex-1">{x.nome}</span><StatusNoAr m={x.monitor} />
            <span className="valor text-[13px]">{tot ? Math.round((feito / tot) * 100) : 0}%</span>
            <Selo grupo="projeto" v={x.status} pequeno />
          </Link>
        );
      }} />}
      {aba === 'conteudo' && (
        <div className="space-y-6">
          <div>
            <h3 className="mb-2 font-semibold">Planejamentos</h3>
            <ListaSimples itens={f.planos} vazio="Nenhum planejamento." render={(x) => (
              <Link to={`/conteudo?cliente=${c.id}&mes=${x.mes}`} className="flex items-center gap-3 px-4 py-3 hover:bg-papel">
                <span className="flex-1">{x.mes}</span><span className="text-[12.5px] text-apoio">enviar até {data(x.enviar_ate)}</span><Selo grupo="plano" v={x.status} pequeno />
              </Link>
            )} />
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Pedidos de material à equipe do cliente</h3>
            <Crud recurso="pedidos_material" titulo="Pedir material" filtros={{ cliente_id: c.id }} campos={CAMPOS.pedidos_material} novoPadrao={{ status: 'pendente' }} busca={false}
              colunas={[col.texto('O que precisa', 'descricao'), col.data('Prazo', 'prazo'), { r: 'Arquivos', v: (l) => l.arquivos }, col.selo('Status', 'status', 'material')]} />
          </div>
        </div>
      )}
      {aba === 'redes' && (
        <div className="space-y-6">
          <div><h3 className="mb-2 font-semibold">Desempenho</h3><Desempenho clienteId={c.id} /></div>
          <div><h3 className="mb-2 font-semibold">Anúncios</h3><Anuncios clienteId={c.id} /></div>
          <div><h3 className="mb-2 font-semibold">Contas conectadas</h3><Conexoes clienteId={c.id} /></div>
        </div>
      )}
      {aba === 'trafego' && (
        <Crud recurso="campanhas" titulo="Nova campanha" filtros={{ cliente_id: c.id }} campos={CAMPOS.campanhas} novoPadrao={{ plataforma: 'meta', status: 'planejada', resultado_nome: 'leads' }}
          colunas={[col.texto('Campanha', 'nome'), col.selo('Plataforma', 'plataforma', 'plataforma'), col.reais('Investido', 'investido_centavos'), { r: 'Resultados', v: (l) => `${l.resultados} ${l.resultado_nome ?? ''}` }, { r: 'Custo/resultado', v: (l) => (l.resultados ? reais(Math.round(l.investido_centavos / l.resultados)) : '—'), alinhar: 'direita' }, col.selo('Status', 'status', 'campanha')]} />
      )}
      {aba === 'suporte' && <ListaSimples itens={f.chamados} vazio="Nenhum chamado." novo={`/suporte?novo=${c.id}`} render={(x) => (
        <Link to={`/suporte/${x.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-papel">
          <span className="valor text-suave">#{x.numero}</span><span className="flex-1">{x.titulo}</span><span className="text-[12px] text-suave">{quando(x.criado_em)}</span>
          <Selo grupo="prioridade" v={x.prioridade} pequeno /><Selo grupo="chamado" v={x.status} pequeno />
        </Link>
      )} />}
      {aba === 'financeiro' && <FinanceiroCliente f={f} />}
      {aba === 'acessos' && <CofreLista clienteId={c.id} />}
    </div>
  );
}

function ListaSimples({ itens, vazio, render, novo }: { itens: L[]; vazio: string; render: (x: L) => JSX.Element; novo?: string }) {
  const nav = useNavigate();
  return (
    <div>
      {novo && <div className="mb-3 flex justify-end"><button className="btn-principal" onClick={() => nav(novo)}>Novo</button></div>}
      <div className="bloco divide-y divide-linha overflow-hidden">{itens.length ? itens.map((x) => <div key={x.id}>{render(x)}</div>) : <div className="p-8 text-center text-apoio">{vazio}</div>}</div>
    </div>
  );
}

function Resumo({ f, irPara }: { f: L; irPara: (a: Aba) => void }) {
  const qc = useQueryClient();
  const [nota, setNota] = useState('');
  const m = f.margem;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Numero rotulo="Receita mensal" valor={reais(m.receitaMensal)} />
          <Numero rotulo="Custo mensal (Wide)" valor={reais(m.custoMensal)} />
          <Numero rotulo="Margem" valor={reais(m.margem)} destaque={m.margem < 0 ? 'ruim' : m.margem > 0 ? 'bom' : undefined} sub={m.receitaMensal ? `${Math.round((m.margem / m.receitaMensal) * 100)}%` : undefined} />
          <Numero rotulo="Horas no mês" valor={horas(f.horas.mes)} sub={f.horas.a_faturar ? `${horas(f.horas.a_faturar)} a faturar` : undefined} />
        </div>
        <div className="bloco p-4">
          <h3 className="mb-3 font-semibold">Em andamento</h3>
          <div className="space-y-2 text-[14px]">
            {f.projetos.filter((p: L) => !['entregue', 'cancelado'].includes(p.status)).map((p: L) => (
              <Link key={p.id} to={`/implantacoes/${p.id}`} className="flex items-center gap-2 hover:underline"><span className="flex-1">{p.nome}</span><StatusNoAr m={p.monitor} mini /><Selo grupo="projeto" v={p.status} pequeno /></Link>
            ))}
            {f.tarefas.map((t: L) => <div key={t.id} className="flex items-center gap-2 text-apoio">☐ <span className="flex-1">{t.titulo}</span>{t.prazo && <span className="text-[12px]">{data(t.prazo)}</span>}</div>)}
            {f.cobrancas.filter((b: L) => b.status === 'atrasada').map((b: L) => <button key={b.id} onClick={() => irPara('financeiro')} className="flex w-full items-center gap-2 text-wide"><span className="flex-1 text-left">Atrasada: {b.descricao}</span><span className="valor">{reais(b.valor_centavos)}</span></button>)}
            {f.posts.filter((p: L) => ['aprovacao', 'ajuste'].includes(p.status)).map((p: L) => <button key={p.id} onClick={() => irPara('conteudo')} className="flex w-full items-center gap-2"><span className="flex-1 text-left">{p.titulo} ({data(p.data)})</span><Selo grupo="post" v={p.status} pequeno /></button>)}
          </div>
        </div>
        <div className="bloco p-4">
          <h3 className="mb-3 font-semibold">Contatos</h3>
          {f.contatos.length ? f.contatos.map((x: L) => (
            <div key={x.id} className="flex flex-wrap items-center gap-x-3 py-1 text-[14px]"><span className="font-medium">{x.nome}</span><span className="text-apoio">{x.cargo}</span><span className="text-apoio">{telefone(x.telefone)}</span><span className="text-apoio">{x.email}</span></div>
          )) : <button className="text-[14px] text-apoio underline" onClick={() => irPara('contatos')}>Cadastrar contatos</button>}
        </div>
      </div>
      <div className="bloco p-4">
        <h3 className="mb-3 font-semibold">Histórico</h3>
        <form className="mb-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!nota.trim()) return; await api(`/clientes/${f.cliente.id}/nota`, { body: { texto: nota } }); setNota(''); qc.invalidateQueries({ queryKey: ['ficha'] }); }}>
          <input className="campo py-2" placeholder="Anotar algo…" value={nota} onChange={(e) => setNota(e.target.value)} />
          <button className="btn-leve">OK</button>
        </form>
        <div className="max-h-[520px] space-y-2.5 overflow-y-auto rolagem">
          {f.atividades.map((a: L) => (
            <div key={a.id} className="border-l-2 border-linha pl-3 text-[13.5px]">
              <div>{a.texto}</div>
              <div className="text-[11.5px] text-suave">{quando(a.em)} · {a.tipo}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Cadastro({ c }: { c: L }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const nav = useNavigate();
  const end = c.endereco ?? {};
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="bloco p-5 lg:col-span-2">
        <Formulario
          campos={CAMPOS_CLIENTE}
          inicial={c}
          salvar={async (d) => {
            await api(`/r/clientes/${c.id}`, { method: 'PATCH', body: d });
            qc.invalidateQueries();
            avisar('Salvo.');
          }}
          excluir={async () => {
            await api(`/r/clientes/${c.id}`, { method: 'DELETE' });
            qc.invalidateQueries();
            nav('/clientes');
          }}
          extra={(d, set) => <BuscarReceita cnpj={d.cnpj} aplicar={(x) => Object.entries(x).forEach(([k, v]) => set(k, v))} />}
        />
      </div>
      <div className="bloco space-y-3 p-5 text-[14px]">
        <div><div className="rotulo">Endereço (Receita)</div>{[end.logradouro, end.numero, end.complemento, end.bairro, end.cidade && `${end.cidade}/${end.uf}`, end.cep].filter(Boolean).join(', ') || '—'}</div>
        <div><div className="rotulo">Situação</div>{c.situacao ?? '—'}</div>
        <div><div className="rotulo">Sócios</div>{(c.socios ?? []).length ? c.socios.map((s: L) => <div key={s.nome}>{s.nome} <span className="text-suave">{s.qualificacao}</span></div>) : '—'}</div>
        {c.slug_portal && <div><div className="rotulo">Página de aprovação</div><a className="flex items-center gap-1 text-[#2563EB] hover:underline" href={`https://clientes.wideic.com/${c.slug_portal}/`} target="_blank" rel="noreferrer">clientes.wideic.com/{c.slug_portal}/ <ExternalLink size={13} /></a></div>}
        <div><div className="rotulo">Portal do cliente</div>clientes.wideic.com/portal <span className="text-suave">(entra quem tem "acessa o portal" nos contatos)</span></div>
      </div>
    </div>
  );
}

/** Ficha da marca: o que é preciso para criar conteúdo sem perguntar de novo. */
function Marca({ c }: { c: L }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const m = c.marca ?? {};
  const campos = [
    { k: 'logo', r: 'Link do logo oficial', largo: true },
    { k: 'cores', r: 'Cores (hex)', ajuda: 'Ex.: #D0121B, #070707, #FFFFFF' },
    { k: 'fontes', r: 'Fontes' },
    { k: 'tom', r: 'Tom de voz', tipo: 'area' as const },
    { k: 'publico', r: 'Público', tipo: 'area' as const },
    { k: 'pilares', r: 'Pilares / temas que se revezam', tipo: 'lista' as const },
    { k: 'nao_fazer', r: 'O que não fazer', tipo: 'area' as const },
    { k: 'datas', r: 'Datas e ações fixas', tipo: 'area' as const, ajuda: 'Ex.: Quinta Saudável toda quinta' },
    { k: 'drive', r: 'Pasta de arquivos (Drive)', largo: true },
    { k: 'obs', r: 'Observações', tipo: 'area' as const },
  ];
  return (
    <div className="bloco max-w-3xl p-5">
      <Formulario campos={campos} inicial={m} salvar={async (d) => { await api(`/r/clientes/${c.id}`, { method: 'PATCH', body: { marca: { ...m, ...d } } }); qc.invalidateQueries(); avisar('Ficha da marca salva.'); }} />
    </div>
  );
}

function FinanceiroCliente({ f }: { f: L }) {
  const c = f.cliente;
  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-2 font-semibold">Mensalidades (geram as cobranças sozinhas)</h3>
        <Crud recurso="recorrencias" titulo="Nova mensalidade" filtros={{ cliente_id: c.id }} campos={CAMPOS.recorrencias} novoPadrao={{ dia_vencimento: 10, dias_antes: 10, ativa: true, emitir_nfse: true }} busca={false}
          colunas={[col.texto('Descrição', 'descricao'), col.reais('Valor', 'valor_centavos'), { r: 'Vence dia', v: (l) => l.dia_vencimento }, { r: 'Situação', v: (l) => (l.ativa ? 'ativa' : 'parada') }]} />
      </div>
      <div>
        <h3 className="mb-2 font-semibold">Cobranças</h3>
        <Crud recurso="cobrancas" titulo="Cobrança avulsa" filtros={{ cliente_id: c.id }} campos={CAMPOS.cobrancas} busca={false}
          colunas={[col.texto('Descrição', 'descricao'), col.reais('Valor', 'valor_centavos'), col.data('Vencimento', 'vencimento'), { r: 'Status', v: (l) => <span className="flex gap-1"><Selo grupo="cobranca" v={l.status} pequeno /><Selo grupo="nfse" v={l.nfse_status} pequeno /></span> }]}
          acoesLinha={(l) => <CobrancaAcoes l={l} />} />
      </div>
      <div>
        <h3 className="mb-2 font-semibold">Custos deste cliente</h3>
        <Crud recurso="custos" titulo="Novo custo" filtros={{ cliente_id: c.id }} campos={CAMPOS.custos} novoPadrao={{ categoria: 'servidor', quem_paga: 'wide', recorrente: true }} busca={false}
          colunas={[col.texto('Descrição', 'descricao'), col.selo('Categoria', 'categoria', 'custo'), col.reais('Valor', 'valor_centavos'), { r: 'Frequência', v: (l) => (l.recorrente ? 'mensal' : data(l.data)) }, col.selo('Quem paga', 'quem_paga', 'quemPaga')]} />
      </div>
      <div>
        <h3 className="mb-2 font-semibold">Horas trabalhadas</h3>
        <Crud recurso="horas" titulo="Lançar horas" filtros={{ cliente_id: c.id }} campos={CAMPOS.horas} novoPadrao={{ faturavel: false }} busca={false}
          colunas={[col.data('Data', 'data'), col.texto('O que foi feito', 'descricao'), { r: 'Tempo', v: (l) => horas(l.minutos) }, { r: 'Cobrar', v: (l) => (l.faturavel ? (l.cobranca_id ? 'cobrado' : 'a faturar') : '—') }]} />
      </div>
    </div>
  );
}
