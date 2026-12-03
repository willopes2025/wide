import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { Abas, BotaoAcao, Cabecalho, Carregando, col, Copiar, Crud, EditarRegistro, EtiquetaCliente, Formulario, Selo } from '../componentes/base';
import { useAviso } from '../componentes/ui';
import { CAMPOS } from '../campos';
import { dataHora, linkPortal } from '../formato';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

export function Contratos() {
  const { id } = useParams();
  return id ? <Detalhe id={id} /> : <Lista />;
}

function Lista() {
  const [aba, setAba] = useState<'contratos' | 'modelos'>('contratos');
  const [busca] = useSearchParams();
  const [novo, setNovo] = useState<L | null>(null);
  const nav = useNavigate();
  useEffect(() => {
    const c = busca.get('novo');
    if (c) setNovo({ cliente_id: c, tipo: 'mensalidade', renovacao: 'manual', custos_externos: 'wide', dia_vencimento: 10 });
  }, [busca]);
  return (
    <div>
      <Cabecalho titulo="Contratos" sub="Modelos, geração com os dados do cliente, assinatura eletrônica por código (e-mail + WhatsApp) e aditivos." />
      <Abas ativa={aba} mudar={setAba} abas={[{ v: 'contratos', t: 'Contratos' }, { v: 'modelos', t: 'Modelos' }]} />
      {aba === 'contratos' ? (
        <Crud recurso="contratos" titulo="Novo contrato" campos={CAMPOS.contratos} novoPadrao={{ tipo: 'mensalidade', renovacao: 'manual', custos_externos: 'wide', dia_vencimento: 10 }}
          aoAbrir={(l) => nav(`/contratos/${l.id}`)}
          colunas={[{ r: 'Nº', v: (l) => <span className="valor text-suave">#{l.numero}</span> }, col.cliente(), col.texto('Título', 'titulo'), col.selo('Tipo', 'tipo', 'tipoContrato'), col.reais('Mensal', 'valor_mensal_centavos'), col.reais('Total', 'valor_total_centavos'), col.data('Fim', 'fim'), col.selo('Status', 'status', 'contrato')]} />
      ) : (
        <Crud recurso="contrato_modelos" titulo="Novo modelo" novoPadrao={{ tipo: 'mensalidade', corpo: '' }}
          campos={[{ k: 'nome', r: 'Nome', obrigatorio: true, largo: true }, { k: 'tipo', r: 'Tipo', tipo: 'opcoes', grupo: 'tipoContrato', obrigatorio: true }, { k: 'corpo', r: 'Texto do contrato', tipo: 'area', obrigatorio: true, ajuda: VARIAVEIS }]}
          colunas={[col.texto('Modelo', 'nome'), col.selo('Tipo', 'tipo', 'tipoContrato')]} />
      )}
      <EditarRegistro recurso="contratos" campos={CAMPOS.contratos} registro={novo} fechar={() => setNovo(null)} titulo="Novo contrato" aoSalvar={(r) => nav(`/contratos/${r.id}`)} largura={720} />
    </div>
  );
}

const VARIAVEIS = 'Variáveis: {{cliente.razao_social}} {{cliente.cnpj}} {{cliente.endereco}} {{cliente.representante}} {{contrato.numero}} {{contrato.titulo}} {{contrato.servicos}} {{contrato.valor_mensal}} {{contrato.valor_total}} {{contrato.parcelas}} {{contrato.dia_vencimento}} {{contrato.inicio}} {{contrato.fim}} {{contrato.meses_suporte}} {{contrato.apos_fim}} {{contrato.valor_hora}} {{contrato.custos_externos}} {{wide.nome}} {{wide.cnpj}} {{wide.endereco}} {{wide.representante}} {{cidade_foro}} {{data_hoje}}';

function Detalhe({ id }: { id: string }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const q = useQuery({ queryKey: ['r', 'contratos', id], queryFn: () => api<L>(`/r/contratos/${id}`) });
  const modelos = useQuery({ queryKey: ['r', 'contrato_modelos'], queryFn: () => api<L[]>('/r/contrato_modelos') });
  const [corpo, setCorpo] = useState<string | null>(null);
  const [modelo, setModelo] = useState('');
  if (!q.data) return <Carregando />;
  const c = q.data;
  const texto = corpo ?? c.corpo ?? '';
  const editavel = ['rascunho', 'aguardando_assinatura'].includes(c.status);
  const link = linkPortal(`/portal/contrato/${c.token}`);
  return (
    <div>
      <Link to="/contratos" className="mb-3 inline-flex items-center gap-1 text-[13.5px] text-apoio hover:text-tinta"><ArrowLeft size={15} /> Contratos</Link>
      <Cabecalho
        titulo={`#${c.numero} ${c.titulo}`}
        sub={<span className="flex items-center gap-3"><Link to={`/clientes/${c.cliente_id}`}><EtiquetaCliente nome={c.cliente_nome} cor={c.cliente_cor} /></Link><Selo grupo="tipoContrato" v={c.tipo} pequeno /><Selo grupo="contrato" v={c.status} /></span>}
        acoes={
          <>
            {editavel && <BotaoAcao rotulo={c.status === 'rascunho' ? 'Enviar para assinatura' : 'Reenviar link'} classe="btn-principal" caminho={`/contratos/${id}/enviar`} confirmar="Enviar o link de assinatura ao cliente (contatos que recebem faturas)?" ok="Link de assinatura enviado." />}
            {c.status !== 'rascunho' && <Copiar texto={link} />}
            {c.status === 'ativo' && <BotaoAcao rotulo="Encerrar" caminho={`/contratos/${id}/status`} corpo={{ status: 'encerrado' }} confirmar="Encerrar o contrato? As mensalidades ligadas a ele param." />}
            {c.status === 'aguardando_assinatura' && <BotaoAcao rotulo="Voltar a rascunho" caminho={`/contratos/${id}/status`} corpo={{ status: 'rascunho' }} />}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="bloco p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h3 className="mr-auto font-semibold">Texto do contrato</h3>
            {c.status === 'rascunho' && (
              <>
                <select className="campo w-auto py-2" value={modelo} onChange={(e) => setModelo(e.target.value)}>
                  <option value="">Gerar a partir do modelo…</option>
                  {(modelos.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                </select>
                {modelo && <BotaoAcao rotulo="Gerar" caminho={`/contratos/${id}/gerar`} corpo={{ modelo_id: modelo }} aoTerminar={(r) => setCorpo(r.corpo)} ok="Texto gerado com os dados do cliente." />}
              </>
            )}
          </div>
          <textarea className="campo min-h-[560px] font-mono text-[13px] leading-relaxed" value={texto} readOnly={c.status !== 'rascunho'} onChange={(e) => setCorpo(e.target.value)} placeholder="Escolha um modelo e clique em Gerar, ou escreva o contrato." />
          {c.status === 'rascunho' && corpo !== null && corpo !== c.corpo && (
            <div className="mt-3 flex justify-end"><button className="btn-principal" onClick={async () => { await api(`/r/contratos/${id}`, { method: 'PATCH', body: { corpo } }); qc.invalidateQueries(); setCorpo(null); avisar('Texto salvo.'); }}>Salvar texto</button></div>
          )}
          <p className="mt-2 text-[12px] text-suave">Modelos são pontos de partida; revise com seu advogado. Ao enviar, as {'{{variáveis}}'} que sobraram são preenchidas de novo com os dados atuais.</p>
        </div>
        <div className="space-y-4">
          {(c.assinatura_cliente || c.assinatura_wide) && (
            <div className="bloco p-4 text-[13.5px]">
              <h3 className="mb-2 flex items-center gap-2 font-semibold"><ShieldCheck size={16} className="text-ok" /> Assinaturas</h3>
              {c.assinatura_wide && <div className="mb-2"><b>Wide:</b> {c.assinatura_wide.nome} · {dataHora(c.assinatura_wide.em)}</div>}
              {c.assinatura_cliente ? (
                <div><b>Cliente:</b> {c.assinatura_cliente.nome} ({c.assinatura_cliente.documento})<br />{c.assinatura_cliente.email} · IP {c.assinatura_cliente.ip}<br />{dataHora(c.assinatura_cliente.em)}<div className="mt-1 break-all font-mono text-[11px] text-suave">hash {c.assinatura_cliente.hash}</div></div>
              ) : <div className="text-apoio">Aguardando o cliente.</div>}
            </div>
          )}
          <div className="bloco p-4">
            <h3 className="mb-3 font-semibold">Dados do contrato</h3>
            <Formulario campos={CAMPOS.contratos} inicial={c} salvar={async (d) => { await api(`/r/contratos/${id}`, { method: 'PATCH', body: d }); qc.invalidateQueries(); avisar('Salvo. Gere o texto de novo para atualizar as variáveis.'); }} />
          </div>
          <Link to={`/contratos?novo=${c.cliente_id}`} className="btn-leve w-full"><Plus size={15} /> Aditivo / novo contrato deste cliente</Link>
        </div>
      </div>
    </div>
  );
}
