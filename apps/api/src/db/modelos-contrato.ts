/**
 * Modelos de contrato iniciais. Revise com seu advogado antes de usar:
 * são pontos de partida, não parecer jurídico.
 * Variáveis entre {{ }} são preenchidas na hora de gerar.
 */
const PARTES = `CONTRATADA: {{wide.nome}}, CNPJ {{wide.cnpj}}, com sede em {{wide.endereco}}, neste ato representada por {{wide.representante}}.

CONTRATANTE: {{cliente.razao_social}}, CNPJ {{cliente.cnpj}}, com sede em {{cliente.endereco}}, neste ato representada por {{cliente.representante}}.`;

const FINAL = `CLÁUSULA — PROTEÇÃO DE DADOS (LGPD)
As partes tratarão os dados pessoais a que tiverem acesso somente para executar este contrato, conforme a Lei 13.709/2018. A CONTRATADA atua como operadora dos dados dos clientes e leads da CONTRATANTE, seguindo as instruções dela, e adota medidas de segurança para protegê-los. Acessos e senhas fornecidos pela CONTRATANTE são guardados de forma criptografada e usados apenas para o serviço.

CLÁUSULA — CONFIDENCIALIDADE
As partes manterão sigilo sobre informações comerciais, estratégicas e técnicas da outra parte, durante o contrato e por 2 (dois) anos após o seu término.

CLÁUSULA — ASSINATURA ELETRÔNICA
As partes reconhecem como válida a assinatura eletrônica deste contrato, feita com confirmação por código enviado ao e-mail e ao WhatsApp do signatário, com registro de data, hora e IP, nos termos do art. 10, § 2º, da MP 2.200-2/2001.

CLÁUSULA — FORO
Fica eleito o foro de {{cidade_foro}} para resolver qualquer questão deste contrato.

{{cidade_foro}}, {{data_hoje}}.`;

export const MODELOS = [
  {
    nome: 'Prestação de serviços mensais (CRM, automação, conteúdo, tráfego)',
    tipo: 'mensalidade',
    corpo: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS Nº {{contrato.numero}}
{{contrato.titulo}}

${PARTES}

CLÁUSULA 1 — OBJETO
A CONTRATADA prestará à CONTRATANTE os seguintes serviços:
{{contrato.servicos}}

CLÁUSULA 2 — VALOR E PAGAMENTO
Pelos serviços, a CONTRATANTE pagará {{contrato.valor_mensal}} por mês, com vencimento todo dia {{contrato.dia_vencimento}}, por Pix, boleto ou cartão, pelo link enviado pela CONTRATADA. A nota fiscal de serviço é emitida após o pagamento. O atraso gera multa de 2% e juros de 1% ao mês; após 15 dias de atraso, a CONTRATADA pode suspender os serviços até a regularização.

CLÁUSULA 3 — PRAZO
O contrato começa em {{contrato.inicio}} e vale por prazo indeterminado (ou até {{contrato.fim}}, se preenchido). Qualquer parte pode encerrá-lo avisando com 30 (trinta) dias de antecedência, sem multa, pagando os serviços já prestados.

CLÁUSULA 4 — RESPONSABILIDADES DA CONTRATANTE
Fornecer os acessos, informações, materiais (fotos, vídeos, dados) e aprovações necessários, nos prazos combinados. Atrasos de aprovação ou de material adiam as entregas na mesma proporção. Conteúdo e campanhas só são publicados depois de aprovados.

CLÁUSULA 5 — CUSTOS EXTERNOS
Verba de anúncios, ferramentas, APIs e hospedagem ficam {{contrato.custos_externos}}.

CLÁUSULA 6 — RESULTADOS
A CONTRATADA se compromete com a boa execução dos serviços, mas não garante número de vendas, leads ou resultados, que dependem também de fatores fora do controle dela.

${FINAL}`,
  },
  {
    nome: 'Desenvolvimento de sistema com suporte',
    tipo: 'sistema',
    corpo: `CONTRATO DE DESENVOLVIMENTO DE SISTEMA Nº {{contrato.numero}}
{{contrato.titulo}}

${PARTES}

CLÁUSULA 1 — OBJETO
A CONTRATADA desenvolverá e implantará para a CONTRATANTE o sistema descrito abaixo, incluindo implantação, treinamento da equipe e suporte:
{{contrato.servicos}}

CLÁUSULA 2 — ENTREGA
A primeira versão será entregue no prazo combinado a partir do início ({{contrato.inicio}}), dependendo do envio dos acessos e informações pela CONTRATANTE. A entrega é registrada pela homologação da CONTRATANTE no próprio sistema ou por mensagem.

CLÁUSULA 3 — VALOR E PAGAMENTO
Valor total: {{contrato.valor_total}}, em {{contrato.parcelas}} parcela(s) de {{contrato.valor_mensal}}, com vencimento todo dia {{contrato.dia_vencimento}}, por Pix, boleto ou cartão. A nota fiscal de serviço é emitida após cada pagamento. Atraso: multa de 2% e juros de 1% ao mês.

CLÁUSULA 4 — PROPRIEDADE DO SISTEMA
Após a quitação, a CONTRATANTE é dona do sistema e do código-fonte desenvolvido para ela. Componentes de uso geral da CONTRATADA (bibliotecas e módulos reaproveitados em outros projetos) continuam podendo ser usados pela CONTRATADA.

CLÁUSULA 5 — SUPORTE, CORREÇÕES E ALTERAÇÕES
Durante {{contrato.meses_suporte}} meses a partir da entrega, a CONTRATADA presta suporte, corrige erros e faz alterações combinadas, pelo portal ou WhatsApp, respondendo conforme a prioridade (urgente: até 2 horas úteis; alta: 8 h; média: 24 h; baixa: 72 h). Após esse período: {{contrato.apos_fim}}. Hora técnica avulsa: {{contrato.valor_hora}}.

CLÁUSULA 6 — CUSTOS EXTERNOS
Hospedagem, domínio, APIs (WhatsApp, IA, nota fiscal, pagamentos, consultas) e demais serviços de terceiros ficam {{contrato.custos_externos}}.

CLÁUSULA 7 — RESCISÃO
Se a CONTRATANTE encerrar o contrato antes da entrega, paga o que já foi desenvolvido, proporcionalmente às etapas concluídas.

${FINAL}`,
  },
  {
    nome: 'Projeto fechado (criativos, implantação pontual, consultoria)',
    tipo: 'projeto',
    corpo: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS — PROJETO Nº {{contrato.numero}}
{{contrato.titulo}}

${PARTES}

CLÁUSULA 1 — OBJETO
{{contrato.servicos}}

CLÁUSULA 2 — VALOR
Valor total do projeto: {{contrato.valor_total}}, em {{contrato.parcelas}} parcela(s), por Pix, boleto ou cartão, pelo link enviado pela CONTRATADA. Nota fiscal após o pagamento.

CLÁUSULA 3 — ENTREGA E APROVAÇÃO
Prazo contado a partir de {{contrato.inicio}} e do recebimento dos materiais. Estão incluídas até 2 (duas) rodadas de ajustes por entrega; ajustes além disso ou mudança de escopo são orçados à parte.

CLÁUSULA 4 — CUSTOS EXTERNOS
Ferramentas, créditos de IA, verba de anúncios e serviços de terceiros ficam {{contrato.custos_externos}}.

${FINAL}`,
  },
  {
    nome: 'Aditivo contratual',
    tipo: 'aditivo',
    corpo: `TERMO ADITIVO AO CONTRATO — Nº {{contrato.numero}}
{{contrato.titulo}}

${PARTES}

As partes resolvem aditar o contrato anterior para incluir/alterar o seguinte:
{{contrato.servicos}}

Valor mensal a partir deste aditivo: {{contrato.valor_mensal}}. Valor total do aditivo: {{contrato.valor_total}}.

Ficam mantidas todas as demais cláusulas do contrato original que não conflitem com este aditivo.

{{cidade_foro}}, {{data_hoje}}.`,
  },
];
