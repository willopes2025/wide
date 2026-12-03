import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Cabecalho, CampoDef, Carregando, EditarRegistro, Selo } from '../componentes/base';
import { useAviso } from '../componentes/ui';
import { documento, reais } from '../formato';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

export const CAMPOS_CLIENTE: CampoDef[] = [
  { k: 'nome', r: 'Nome (como você chama)', obrigatorio: true },
  { k: 'tipo', r: 'Tipo', tipo: 'opcoes', grupo: 'tipoCliente', obrigatorio: true },
  { k: 'status', r: 'Status', tipo: 'opcoes', grupo: 'cliente', obrigatorio: true },
  { k: 'cnpj', r: 'CNPJ', ajuda: 'Use o botão "Buscar na Receita" para preencher o resto.' },
  { k: 'razao_social', r: 'Razão social' },
  { k: 'cnae', r: 'Atividade (CNAE)' },
  { k: 'telefone', r: 'Telefone', tipo: 'tel' },
  { k: 'email', r: 'E-mail', tipo: 'email' },
  { k: 'whatsapp_aprovacao', r: 'WhatsApp que recebe as aprovações', tipo: 'tel', ajuda: 'Recebe os links de planejamento e de artes.' },
  { k: 'cor', r: 'Cor do cliente', tipo: 'cor' },
  { k: 'instagram', r: 'Instagram' },
  { k: 'slug_postagens', r: 'Slug no servidor de Postagens', ajuda: 'Ex.: mercearia, aritana, soul' },
  { k: 'slug_portal', r: 'Pasta de aprovação', ajuda: 'clientes.wideic.com/<pasta>/' },
  { k: 'meta_ad_account', r: 'Conta de anúncios da Meta', ajuda: 'act_123456789 (para ver os anúncios em Redes sociais)' },
  { k: 'cliente_desde', r: 'Cliente desde', tipo: 'data' },
  { k: 'emitir_nfse', r: 'Emitir NFS-e', tipo: 'bool' },
  { k: 'asaas_customer_id', r: 'ID no Asaas', ajuda: 'Preenchido sozinho na primeira cobrança.' },
  { k: 'observacoes', r: 'Observações', tipo: 'area' },
];

export function BuscarReceita({ cnpj, aplicar }: { cnpj?: string; aplicar: (d: L) => void }) {
  const avisar = useAviso();
  const [ocupado, setOcupado] = useState(false);
  return (
    <button
      type="button"
      className="btn-leve mt-4"
      disabled={ocupado}
      onClick={async () => {
        const c = (cnpj ?? '').replace(/\D/g, '');
        if (c.length !== 14) return avisar('Digite o CNPJ com 14 dígitos.', 'erro');
        setOcupado(true);
        try {
          const r = await api<L>(`/cnpj/${c}`);
          aplicar({ cnpj: c, razao_social: r.razaoSocial, cnae: r.cnae, situacao: r.situacao, endereco: r.endereco, socios: r.socios, telefone: r.telefone, email: r.email });
          avisar(`Dados da Receita preenchidos (${r.situacao ?? 'situação não informada'}).`);
        } catch (e) {
          avisar((e as Error).message, 'erro');
        } finally {
          setOcupado(false);
        }
      }}
    >
      <Search size={15} /> {ocupado ? 'Buscando…' : 'Buscar na Receita'}
    </button>
  );
}

export function Clientes() {
  const nav = useNavigate();
  const [novo, setNovo] = useState<L | null>(null);
  const [termo, setTermo] = useState('');
  const q = useQuery({ queryKey: ['r', 'clientes', 'lista'], queryFn: () => api<L[]>('/r/clientes') });
  const lista = (q.data ?? []).filter((c) => !termo || `${c.nome} ${c.razao_social ?? ''} ${c.cnpj ?? ''}`.toLowerCase().includes(termo.toLowerCase()));
  const grupos = [
    { t: 'Clientes', l: lista.filter((c) => c.tipo === 'externo') },
    { t: 'Operações do grupo', l: lista.filter((c) => c.tipo === 'interno') },
  ];
  return (
    <div>
      <Cabecalho titulo="Clientes" sub="Ficha completa de cada cliente e das operações do grupo." acoes={<button className="btn-principal" onClick={() => setNovo({ tipo: 'externo', status: 'implantacao', cor: '#D0121B', emitir_nfse: true })}><Plus size={16} /> Novo cliente</button>} />
      <div className="relative mb-5 max-w-xs">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-suave" />
        <input className="campo py-2 pl-9" placeholder="Buscar…" value={termo} onChange={(e) => setTermo(e.target.value)} />
      </div>
      {!q.data ? <Carregando /> : grupos.map((g) => (
        <section key={g.t} className="mb-8">
          <h2 className="mb-3 text-[17px] font-semibold">{g.t} <span className="text-apoio">({g.l.length})</span></h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {g.l.map((c) => (
              <button key={c.id} onClick={() => nav(`/clientes/${c.id}`)} className="bloco flex gap-3 p-4 text-left transition hover:border-tinta/30">
                <span className="mt-1 h-9 w-1.5 shrink-0 rounded-full" style={{ background: c.cor }} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-display text-[16.5px] font-semibold">{c.nome}</span>
                    <Selo grupo="cliente" v={c.status} pequeno />
                  </div>
                  <div className="truncate text-[12.5px] text-apoio">{c.razao_social ?? (c.cnpj ? documento(c.cnpj) : c.instagram ?? '—')}</div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] text-apoio">
                    {Number(c.mensal_centavos) > 0 && <span className="valor text-tinta">{reais(c.mensal_centavos)}/mês</span>}
                    {Number(c.aprovacoes_pendentes) > 0 && <span className="text-alerta">{c.aprovacoes_pendentes} aprovação(ões)</span>}
                    {Number(c.chamados_abertos) > 0 && <span>{c.chamados_abertos} chamado(s)</span>}
                    {Number(c.cobrancas_atrasadas) > 0 && <span className="text-wide">{c.cobrancas_atrasadas} atrasada(s)</span>}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      ))}
      <EditarRegistro recurso="clientes" campos={CAMPOS_CLIENTE} registro={novo} fechar={() => setNovo(null)} titulo="Novo cliente" aoSalvar={(r) => nav(`/clientes/${r.id}`)} largura={720} extra={(d, set) => <BuscarReceita cnpj={d.cnpj} aplicar={(x) => Object.entries(x).forEach(([k, v]) => set(k, v))} />} />
    </div>
  );
}
