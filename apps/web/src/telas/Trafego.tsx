import { Cabecalho, col, Crud } from '../componentes/base';
import { CAMPOS } from '../campos';
import { reais } from '../formato';

export function Trafego() {
  return (
    <div>
      <Cabecalho titulo="Tráfego pago" sub="Campanhas por cliente: verba, investido, resultados e custo por resultado." />
      <Crud recurso="campanhas" titulo="Nova campanha" campos={CAMPOS.campanhas} novoPadrao={{ plataforma: 'meta', status: 'planejada', resultado_nome: 'leads' }}
        colunas={[col.cliente(), col.texto('Campanha', 'nome'), col.selo('Plataforma', 'plataforma', 'plataforma'), col.reais('Verba', 'verba_total_centavos'), col.reais('Investido', 'investido_centavos'),
          { r: 'Resultados', v: (l) => `${l.resultados} ${l.resultado_nome ?? ''}` }, { r: 'CTR', v: (l) => (l.impressoes ? `${((l.cliques / l.impressoes) * 100).toFixed(2).replace('.', ',')}%` : '—'), alinhar: 'direita' },
          { r: 'Custo/resultado', v: (l) => (l.resultados ? <span className="valor">{reais(Math.round(l.investido_centavos / l.resultados))}</span> : '—'), alinhar: 'direita' }, col.data('Fim', 'fim'), col.selo('Status', 'status', 'campanha')]}
        vazio="Cadastre as campanhas que você gerencia para cada cliente. Atualize investido e resultados para ver o custo por resultado e mostrar no relatório do mês." />
      <p className="mt-3 text-[12.5px] text-suave">Os números são lançados por você (ou pelo Claude pelo MCP). A leitura automática da Meta pode ser ligada depois pelo MCP de anúncios.</p>
    </div>
  );
}
