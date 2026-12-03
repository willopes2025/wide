import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { Cabecalho, col, Crud, Numero } from '../componentes/base';
import { CAMPOS } from '../campos';
import { reais } from '../formato';
import { rotulo } from '../rotulos';

export function Produtos() {
  const p = useQuery({ queryKey: ['painel'], queryFn: () => api('/painel') });
  return (
    <div>
      <Cabecalho titulo="Produtos SaaS" sub="Assinantes e receita do Wide Leads, Widezap, Cérebro Wide e Wide Cobranças." />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {(p.data?.saas ?? []).map((s: { produto: string; ativas: number; mrr: number }) => <Numero key={s.produto} rotulo={rotulo('produto', s.produto)} valor={reais(s.mrr)} sub={`${s.ativas} assinante(s) ativo(s)`} />)}
      </div>
      <Crud recurso="saas_assinaturas" titulo="Novo assinante" campos={CAMPOS.saas_assinaturas} novoPadrao={{ produto: 'widezap', status: 'ativa' }}
        colunas={[col.selo('Produto', 'produto', 'produto'), col.texto('Assinante', 'nome'), col.texto('Plano', 'plano'), col.reais('Mensal', 'valor_mensal_centavos'), col.data('Desde', 'inicio'), col.selo('Status', 'status', 'assinatura')]} />
    </div>
  );
}
