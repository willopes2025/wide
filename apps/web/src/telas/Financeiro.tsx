import { useQuery } from '@tanstack/react-query';
import { Copy, ExternalLink, FileText, Plus, RefreshCw, Send } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { Abas, BotaoAcao, Cabecalho, Carregando, col, Crud, EtiquetaCliente, Numero, Selo } from '../componentes/base';
import { Modal, useAviso } from '../componentes/ui';
import { CAMPOS } from '../campos';
import { data, hojeISO, horas, mesAtual, mesNome, reais, somarMes } from '../formato';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

export function CobrancaAcoes({ l }: { l: L }) {
  const avisar = useAviso();
  return (
    <div className="flex justify-end gap-1">
      {!l.asaas_id && ['pendente', 'atrasada'].includes(l.status) && <BotaoAcao rotulo="Enviar" caminho={`/cobrancas/${l.id}/asaas`} classe="btn-fantasma px-2 py-1 text-[13px]" icone={<Send size={14} />} ok="Cobrança criada no Asaas e enviada." />}
      {l.link_pagamento && <a className="btn-fantasma px-2 py-1 text-[13px]" href={l.link_pagamento} target="_blank" rel="noreferrer"><ExternalLink size={14} /></a>}
      {l.pix_copia_cola && <button className="btn-fantasma px-2 py-1 text-[13px]" title="Copiar Pix" onClick={() => navigator.clipboard.writeText(l.pix_copia_cola).then(() => avisar('Pix copiado.'))}><Copy size={14} /></button>}
      {l.status !== 'paga' && l.status !== 'cancelada' && <BotaoAcao rotulo="Baixa" caminho={`/cobrancas/${l.id}/baixa`} classe="btn-fantasma px-2 py-1 text-[13px]" confirmar="Marcar como paga hoje (pagamento fora do Asaas)?" />}
      {l.status === 'paga' && l.asaas_id && !['emitida', 'agendada'].includes(l.nfse_status) && <BotaoAcao rotulo="NF" caminho={`/cobrancas/${l.id}/nfse`} classe="btn-fantasma px-2 py-1 text-[13px]" icone={<FileText size={14} />} ok="NFS-e solicitada." />}
      {l.nfse_url && <a className="btn-fantasma px-2 py-1 text-[13px]" href={l.nfse_url} target="_blank" rel="noreferrer">NF</a>}
      {l.status !== 'paga' && l.status !== 'cancelada' && <BotaoAcao rotulo="Cancelar" caminho={`/cobrancas/${l.id}/cancelar`} classe="btn-fantasma px-2 py-1 text-[13px] text-wide" confirmar="Cancelar esta cobrança (e no Asaas)?" />}
    </div>
  );
}

type Aba = 'cobrancas' | 'margem' | 'recorrencias' | 'custos' | 'horas';

export function Financeiro() {
  const [aba, setAba] = useState<Aba>('cobrancas');
  const [status, setStatus] = useState('pendente,enviada,atrasada');
  return (
    <div>
      <Cabecalho
        titulo="Financeiro"
        sub="Cobranças pelo Asaas (Pix, boleto e cartão), NFS-e, mensalidades, custos e margem real por cliente."
        acoes={<>
          <BotaoAcao rotulo="Gerar mensalidades agora" caminho="/financeiro/gerar-recorrencias" icone={<RefreshCw size={15} />} aoTerminar={() => {}} ok="Mensalidades conferidas." />
          <BotaoAcao rotulo="Conferir Asaas" caminho="/financeiro/sincronizar" ok="Status atualizados." />
        </>}
      />
      <Abas ativa={aba} mudar={setAba} abas={[{ v: 'cobrancas', t: 'Cobranças' }, { v: 'margem', t: 'Margem por cliente' }, { v: 'recorrencias', t: 'Mensalidades' }, { v: 'custos', t: 'Custos' }, { v: 'horas', t: 'Horas' }]} />
      {aba === 'cobrancas' && (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {[['pendente,enviada,atrasada', 'Em aberto'], ['atrasada', 'Atrasadas'], ['paga', 'Pagas'], ['', 'Todas']].map(([v, t]) => (
              <button key={t} className={`rounded-full border px-3.5 py-1.5 text-[13.5px] ${status === v ? 'border-tinta bg-tinta text-white' : 'border-linha bg-white'}`} onClick={() => setStatus(v)}>{t}</button>
            ))}
          </div>
          <Crud recurso="cobrancas" titulo="Cobrança avulsa" filtros={status ? { status } : {}} campos={CAMPOS.cobrancas} novoPadrao={{ vencimento: hojeISO() }}
            colunas={[col.cliente(), col.texto('Descrição', 'descricao'), col.reais('Valor', 'valor_centavos'), col.data('Vencimento', 'vencimento'), { r: 'Status', v: (l) => <span className="flex gap-1"><Selo grupo="cobranca" v={l.status} pequeno /><Selo grupo="nfse" v={l.nfse_status} pequeno /></span> }]}
            acoesLinha={(l) => <CobrancaAcoes l={l} />} />
          <p className="mt-3 text-[12.5px] text-suave">"Enviar" cria a cobrança no Asaas e manda o link para quem recebe faturas do cliente. Mensalidades são geradas sozinhas X dias antes do vencimento (padrão 10).</p>
        </>
      )}
      {aba === 'margem' && <Margem />}
      {aba === 'recorrencias' && (
        <Crud recurso="recorrencias" titulo="Nova mensalidade" campos={CAMPOS.recorrencias} novoPadrao={{ dia_vencimento: 10, dias_antes: 10, ativa: true, emitir_nfse: true }}
          colunas={[col.cliente(), col.texto('Descrição', 'descricao'), col.reais('Valor', 'valor_centavos'), { r: 'Vence dia', v: (l) => l.dia_vencimento }, { r: 'Parcelas', v: (l) => l.parcelas_total ?? '∞' }, { r: 'Situação', v: (l) => (l.ativa ? 'ativa' : 'parada') }]} />
      )}
      {aba === 'custos' && (
        <Crud recurso="custos" titulo="Novo custo" campos={CAMPOS.custos} novoPadrao={{ categoria: 'servidor', quem_paga: 'wide', recorrente: true }}
          colunas={[{ r: 'Cliente', v: (l) => <EtiquetaCliente nome={l.cliente_nome ?? 'Geral (Wide)'} cor={l.cliente_cor} /> }, col.texto('Descrição', 'descricao'), col.selo('Categoria', 'categoria', 'custo'), col.reais('Valor', 'valor_centavos'), { r: 'Frequência', v: (l) => (l.recorrente ? 'mensal' : data(l.data)) }, col.selo('Quem paga', 'quem_paga', 'quemPaga')]} />
      )}
      {aba === 'horas' && <Horas />}
    </div>
  );
}

function Margem() {
  const [mes, setMes] = useState(mesAtual());
  const q = useQuery({ queryKey: ['resumo', mes], queryFn: () => api<L>(`/financeiro/resumo?mes=${mes}`) });
  if (!q.data) return <Carregando />;
  const linhas = q.data.porCliente.map((c: L) => ({ ...c, receita: Number(c.mensal) + Number(c.saas), margem: Number(c.mensal) + Number(c.saas) - Number(c.custo) }));
  const geral = q.data.custosGerais.reduce((a: number, c: L) => a + c.valor_centavos, 0);
  const receita = linhas.reduce((a: number, c: L) => a + c.receita, 0);
  const custo = linhas.reduce((a: number, c: L) => a + Number(c.custo), 0) + geral;
  return (
    <div>
      <div className="mb-4 flex items-center gap-2">
        <button className="btn-leve px-3" onClick={() => setMes(somarMes(mes, -1))}>‹</button>
        <span className="min-w-[150px] text-center font-semibold">{mesNome(mes)}</span>
        <button className="btn-leve px-3" onClick={() => setMes(somarMes(mes, 1))}>›</button>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Numero rotulo="Receita recorrente" valor={reais(receita)} />
        <Numero rotulo="Custos (clientes + gerais)" valor={reais(custo)} sub={`gerais ${reais(geral)}`} />
        <Numero rotulo="Margem" valor={reais(receita - custo)} destaque={receita - custo < 0 ? 'ruim' : 'bom'} />
        <Numero rotulo="Recebido no mês" valor={reais(linhas.reduce((a: number, c: L) => a + Number(c.recebido), 0))} />
      </div>
      <div className="bloco overflow-x-auto">
        <table className="w-full text-[14px]">
          <thead><tr className="border-b border-linha text-left text-[12.5px] text-apoio">{['Cliente', 'Mensal', 'SaaS', 'Faturado', 'Recebido', 'Atrasado', 'Custo', 'Margem', 'Horas'].map((h, i) => <th key={h} className={`px-4 py-2.5 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>
            {linhas.map((c: L) => (
              <tr key={c.id} className="border-b border-linha/70 last:border-0">
                <td className="px-4 py-2.5"><EtiquetaCliente nome={c.nome} cor={c.cor} /></td>
                {['mensal', 'saas', 'faturado', 'recebido', 'atrasado', 'custo'].map((k) => <td key={k} className={`valor px-4 py-2.5 text-right ${k === 'atrasado' && Number(c[k]) ? 'text-wide' : ''}`}>{Number(c[k]) ? reais(c[k]) : '—'}</td>)}
                <td className={`valor px-4 py-2.5 text-right font-semibold ${c.margem < 0 ? 'text-wide' : ''}`}>{c.receita || Number(c.custo) ? reais(c.margem) : '—'}</td>
                <td className="valor px-4 py-2.5 text-right">{Number(c.minutos) ? horas(c.minutos) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12.5px] text-suave">Margem = mensalidades ativas + SaaS − custos que a Wide paga para aquele cliente. Custos gerais (VPS, ferramentas) entram só no total.</p>
    </div>
  );
}

function Horas() {
  const [faturar, setFaturar] = useState(false);
  return (
    <div>
      <div className="mb-3 flex justify-end"><button className="btn-leve" onClick={() => setFaturar(true)}><Plus size={15} /> Faturar horas de um cliente</button></div>
      <Crud recurso="horas" titulo="Lançar horas" campos={CAMPOS.horas} novoPadrao={{ faturavel: false, data: hojeISO() }}
        colunas={[col.data('Data', 'data'), col.cliente(), col.texto('O que foi feito', 'descricao'), { r: 'Tempo', v: (l) => horas(l.minutos) }, { r: 'Cobrar', v: (l) => (l.faturavel ? (l.cobranca_id ? 'cobrado' : 'a faturar') : '—') }]} />
      <FaturarHoras aberto={faturar} fechar={() => setFaturar(false)} />
    </div>
  );
}

function FaturarHoras({ aberto, fechar }: { aberto: boolean; fechar: () => void }) {
  const clientes = useQuery({ queryKey: ['r', 'clientes'], queryFn: () => api<L[]>('/r/clientes') });
  const [c, setC] = useState('');
  const [v, setV] = useState(hojeISO());
  return (
    <Modal titulo="Faturar horas" aberto={aberto} fechar={fechar}>
      <p className="mb-4 text-apoio">Junta as horas marcadas "cobrar do cliente" ainda não cobradas numa cobrança, pelo valor da hora do contrato.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <select className="campo" value={c} onChange={(e) => setC(e.target.value)}><option value="">Cliente…</option>{(clientes.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
        <input type="date" className="campo" value={v} onChange={(e) => setV(e.target.value)} />
      </div>
      <div className="mt-5 flex justify-end">{c && <BotaoAcao rotulo="Gerar cobrança" classe="btn-principal" caminho="/horas/faturar" corpo={{ cliente_id: c, vencimento: v }} aoTerminar={fechar} ok="Cobrança das horas criada." />}</div>
    </Modal>
  );
}
