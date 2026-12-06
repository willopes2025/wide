/** Nomes e cores de cada status e opção, num lugar só. */
type Mapa = Record<string, { t: string; c: string }>;

const cinza = '#62626B';
const azul = '#2563EB';
const verde = '#12804F';
const amarelo = '#A6600A';
const vermelho = '#D0121B';
const roxo = '#7C3AED';

export const STATUS: Record<string, Mapa> = {
  cliente: { ativo: { t: 'Ativo', c: verde }, implantacao: { t: 'Em implantação', c: azul }, pausado: { t: 'Pausado', c: amarelo }, encerrado: { t: 'Encerrado', c: cinza } },
  tipoCliente: { interno: { t: 'Operação do grupo', c: roxo }, externo: { t: 'Cliente', c: azul } },
  lead: { novo: { t: 'Novo', c: cinza }, contato: { t: 'Em contato', c: azul }, diagnostico: { t: 'Diagnóstico', c: roxo }, proposta: { t: 'Proposta', c: amarelo }, negociacao: { t: 'Negociação', c: '#C2410C' }, ganho: { t: 'Ganho', c: verde }, perdido: { t: 'Perdido', c: vermelho } },
  origem: { site: { t: 'Site', c: cinza }, instagram: { t: 'Instagram', c: '#C13584' }, whatsapp: { t: 'WhatsApp', c: verde }, indicacao: { t: 'Indicação', c: roxo }, wideleads: { t: 'Wide Leads', c: vermelho }, anuncio: { t: 'Anúncio', c: azul }, evento: { t: 'Evento', c: amarelo }, prospeccao: { t: 'Prospecção', c: cinza }, outro: { t: 'Outro', c: cinza } },
  proposta: { rascunho: { t: 'Rascunho', c: cinza }, enviada: { t: 'Enviada', c: azul }, aceita: { t: 'Aceita', c: verde }, recusada: { t: 'Recusada', c: vermelho } },
  contrato: { rascunho: { t: 'Rascunho', c: cinza }, aguardando_assinatura: { t: 'Aguardando assinatura', c: amarelo }, ativo: { t: 'Ativo', c: verde }, encerrado: { t: 'Encerrado', c: cinza }, cancelado: { t: 'Cancelado', c: vermelho } },
  tipoContrato: { projeto: { t: 'Projeto fechado', c: azul }, mensalidade: { t: 'Mensalidade', c: verde }, sistema: { t: 'Sistema + suporte', c: roxo }, conteudo: { t: 'Conteúdo', c: '#C13584' }, trafego: { t: 'Tráfego', c: amarelo }, aditivo: { t: 'Aditivo', c: cinza }, outro: { t: 'Outro', c: cinza } },
  custosExternos: { wide: { t: 'Wide paga', c: amarelo }, cliente: { t: 'Cliente paga', c: verde }, dividido: { t: 'Dividido', c: azul } },
  renovacao: { automatica: { t: 'Automática', c: verde }, manual: { t: 'Manual', c: amarelo }, nao_renova: { t: 'Não renova', c: cinza } },
  projeto: { planejamento: { t: 'Planejamento', c: cinza }, andamento: { t: 'Em andamento', c: azul }, homologacao: { t: 'Homologação', c: roxo }, treinamento: { t: 'Treinamento', c: amarelo }, entregue: { t: 'Entregue', c: verde }, suporte: { t: 'Em suporte', c: verde }, pausado: { t: 'Pausado', c: amarelo }, cancelado: { t: 'Cancelado', c: vermelho } },
  tipoProjeto: { sistema: { t: 'Sistema', c: roxo }, crm: { t: 'CRM', c: azul }, automacao: { t: 'Automação', c: verde }, conteudo: { t: 'Conteúdo', c: '#C13584' }, trafego: { t: 'Tráfego', c: amarelo }, saas: { t: 'Produto SaaS', c: vermelho }, outro: { t: 'Outro', c: cinza } },
  etapa: { pendente: { t: 'Pendente', c: cinza }, andamento: { t: 'Fazendo', c: azul }, concluida: { t: 'Concluída', c: verde } },
  integracao: { pendente: { t: 'Pendente', c: amarelo }, ok: { t: 'Funcionando', c: verde }, erro: { t: 'Com erro', c: vermelho } },
  plano: { rascunho: { t: 'Rascunho', c: cinza }, enviado: { t: 'Enviado', c: azul }, ajustes: { t: 'Pediu ajustes', c: amarelo }, aprovado: { t: 'Aprovado', c: verde } },
  post: { planejado: { t: 'Planejado', c: cinza }, producao: { t: 'Em produção', c: azul }, aprovacao: { t: 'Aguardando aprovação', c: amarelo }, ajuste: { t: 'Ajuste pedido', c: '#C2410C' }, aprovado: { t: 'Aprovado', c: verde }, agendado: { t: 'Agendado', c: roxo }, publicado: { t: 'Publicado', c: '#0F766E' }, cancelado: { t: 'Cancelado', c: cinza }, erro: { t: 'Erro ao publicar', c: vermelho } },
  formato: { feed: { t: 'Feed', c: azul }, carrossel: { t: 'Carrossel', c: roxo }, reels: { t: 'Reels', c: '#C13584' }, story: { t: 'Story', c: amarelo }, video: { t: 'Vídeo', c: verde }, texto: { t: 'Texto', c: cinza } },
  material: { pendente: { t: 'Pendente', c: amarelo }, recebido: { t: 'Recebido', c: verde }, usado: { t: 'Usado', c: cinza }, cancelado: { t: 'Cancelado', c: cinza } },
  campanha: { planejada: { t: 'Planejada', c: cinza }, ativa: { t: 'Ativa', c: verde }, pausada: { t: 'Pausada', c: amarelo }, encerrada: { t: 'Encerrada', c: cinza } },
  plataforma: { meta: { t: 'Meta', c: azul }, google: { t: 'Google', c: verde }, tiktok: { t: 'TikTok', c: '#111' }, outra: { t: 'Outra', c: cinza } },
  chamado: { aberto: { t: 'Aberto', c: vermelho }, andamento: { t: 'Em andamento', c: azul }, aguardando_cliente: { t: 'Aguardando cliente', c: amarelo }, resolvido: { t: 'Resolvido', c: verde }, fechado: { t: 'Fechado', c: cinza } },
  prioridade: { baixa: { t: 'Baixa', c: cinza }, media: { t: 'Média', c: azul }, alta: { t: 'Alta', c: amarelo }, urgente: { t: 'Urgente', c: vermelho } },
  categoria: { erro: { t: 'Erro', c: vermelho }, duvida: { t: 'Dúvida', c: azul }, melhoria: { t: 'Melhoria', c: roxo }, financeiro: { t: 'Financeiro', c: verde }, acesso: { t: 'Acesso', c: amarelo }, conteudo: { t: 'Conteúdo', c: '#C13584' }, outro: { t: 'Outro', c: cinza } },
  origemChamado: { whatsapp: { t: 'WhatsApp', c: verde }, email: { t: 'E-mail', c: azul }, portal: { t: 'Portal', c: roxo }, manual: { t: 'Manual', c: cinza }, ia: { t: 'IA', c: amarelo }, api: { t: 'API', c: cinza }, sistema: { t: 'Sistema do cliente', c: verde } },
  cobranca: { pendente: { t: 'A enviar', c: cinza }, enviada: { t: 'Enviada', c: azul }, paga: { t: 'Paga', c: verde }, atrasada: { t: 'Atrasada', c: vermelho }, cancelada: { t: 'Cancelada', c: cinza } },
  nfse: { agendada: { t: 'NF agendada', c: azul }, emitida: { t: 'NF emitida', c: verde }, erro: { t: 'NF com erro', c: vermelho }, cancelada: { t: 'NF cancelada', c: cinza } },
  custo: { servidor: { t: 'Servidor', c: azul }, api: { t: 'API', c: roxo }, ia: { t: 'IA', c: '#C13584' }, enriquecimento: { t: 'Enriquecimento', c: amarelo }, ferramenta: { t: 'Ferramenta', c: verde }, trafego: { t: 'Tráfego', c: '#C2410C' }, freelancer: { t: 'Freelancer', c: cinza }, imposto: { t: 'Imposto', c: vermelho }, outro: { t: 'Outro', c: cinza } },
  quemPaga: { wide: { t: 'Wide', c: amarelo }, cliente: { t: 'Cliente', c: verde } },
  produto: { wide_leads: { t: 'Wide Leads', c: vermelho }, widezap: { t: 'Widezap', c: verde }, cerebro_wide: { t: 'Cérebro Wide', c: roxo }, wide_cobrancas: { t: 'Wide Cobranças', c: azul }, outro: { t: 'Outro', c: cinza } },
  assinatura: { teste: { t: 'Teste', c: azul }, ativa: { t: 'Ativa', c: verde }, inadimplente: { t: 'Inadimplente', c: vermelho }, cancelada: { t: 'Cancelada', c: cinza } },
  tarefa: { aberta: { t: 'Aberta', c: azul }, feita: { t: 'Feita', c: verde }, cancelada: { t: 'Cancelada', c: cinza } },
  servico: { sistema: { t: 'Sistema', c: roxo }, crm: { t: 'CRM', c: azul }, automacao: { t: 'Automação', c: verde }, conteudo: { t: 'Conteúdo', c: '#C13584' }, trafego: { t: 'Tráfego', c: amarelo }, saas: { t: 'SaaS', c: vermelho }, consultoria: { t: 'Consultoria', c: cinza }, leads: { t: 'Leads', c: vermelho }, outro: { t: 'Outro', c: cinza } },
  modelo: { projeto: { t: 'Projeto', c: azul }, mensal: { t: 'Mensal', c: verde }, hora: { t: 'Por hora', c: amarelo } },
};

export const opcoes = (grupo: string) => Object.entries(STATUS[grupo]).map(([v, o]) => ({ v, t: o.t }));
export const rotulo = (grupo: string, v?: string | null) => (v ? STATUS[grupo]?.[v]?.t ?? v : '');
export const cor = (grupo: string, v?: string | null) => (v ? STATUS[grupo]?.[v]?.c ?? cinza : cinza);
