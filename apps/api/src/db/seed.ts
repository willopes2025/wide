import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { pool, q, q1 } from './conexao';
import { MODELOS } from './modelos-contrato';

/**
 * Primeira carga: o administrador (Wil), a configuração da Wide e o que já se sabe
 * da operação (clientes, projetos no ar, produtos). Roda uma vez só: se já existe
 * usuário, não faz nada. Valores que o Wil não informou ficam vazios para preencher.
 */
async function main() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const senha = process.env.SEED_ADMIN_SENHA;
  if (!email || !senha) throw new Error('Defina SEED_ADMIN_EMAIL e SEED_ADMIN_SENHA.');
  if (await q1('select 1 from usuarios limit 1')) {
    console.log('Já iniciado; nada a fazer.');
    return;
  }
  await q('insert into usuarios (nome, email, senha_hash) values ($1,$2,$3)', ['Wil', email.toLowerCase(), await bcrypt.hash(senha, 10)]);
  console.log(`Administrador ${email} criado.`);

  await q(`insert into config (chave, valor) values ('empresa', $1) on conflict do nothing`, [
    JSON.stringify({ nome: 'Wide Inteligência Comercial', representante: 'William Lopes', email: 'contato@wideic.com', cidadeForo: 'Vila Velha/ES', slaHoras: { urgente: 2, alta: 8, media: 24, baixa: 72 } }),
  ]);
  await q(`insert into config (chave, valor) values ('whatsapp', $1) on conflict do nothing`, [JSON.stringify({ provedor: 'evolution', avisarNumero: '5527999400707' })]);
  await q(`insert into config (chave, valor) values ('smtp', $1) on conflict do nothing`, [JSON.stringify({ avisarEmail: 'contato@wideic.com' })]);

  for (const m of MODELOS) await q('insert into contrato_modelos (nome, tipo, corpo) values ($1,$2,$3)', [m.nome, m.tipo, m.corpo]);

  const servicos: [string, string, string][] = [
    ['Implantação de CRM (Kommo/Widezap)', 'crm', 'projeto'],
    ['Automação de vendas e atendimento no WhatsApp', 'automacao', 'mensal'],
    ['Agente de IA (SDR/atendimento)', 'automacao', 'mensal'],
    ['Sistema sob medida (ERP/ecossistema)', 'sistema', 'projeto'],
    ['Suporte e manutenção de sistema', 'sistema', 'mensal'],
    ['Gestão de conteúdo do Instagram', 'conteudo', 'mensal'],
    ['Criativos com IA (vídeo, carrossel, estático)', 'conteudo', 'projeto'],
    ['Gestão de tráfego pago', 'trafego', 'mensal'],
    ['Wide Leads (assinatura)', 'leads', 'mensal'],
    ['Widezap (assinatura)', 'saas', 'mensal'],
    ['Cérebro Wide', 'saas', 'mensal'],
    ['Cobrança como serviço (Wide Cobranças)', 'saas', 'mensal'],
    ['Hora técnica', 'consultoria', 'hora'],
  ];
  for (const [nome, tipo, modelo] of servicos) await q('insert into servicos (nome, tipo, modelo) values ($1,$2,$3)', [nome, tipo, modelo]);

  const cli = async (d: Record<string, unknown>) => {
    const cols = Object.keys(d);
    const r = await q1(`insert into clientes (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')}) returning id`, cols.map((c) => d[c]));
    return r.id as string;
  };

  // Operações do grupo (internas)
  const wide = await cli({ nome: 'Wide Inteligência Comercial', tipo: 'interno', cor: '#D0121B', instagram: '@wide_ic', slug_postagens: 'wide', emitir_nfse: false, observacoes: 'Produtos e infraestrutura da própria Wide.' });
  const seven = await cli({ nome: 'Programa Seven', tipo: 'interno', cor: '#1F6FEB', slug_postagens: 'seven', emitir_nfse: false });
  const csv = await cli({ nome: 'Centro de Saúde Visual', tipo: 'interno', cor: '#0E9F6E', slug_postagens: 'csv', emitir_nfse: false, observacoes: 'Exame de vista em Santa Inês, Vila Velha. Leads do funil vão para a loja James & Jesse\'s.' });
  const jj = await cli({ nome: "James & Jesse's", tipo: 'interno', cor: '#B45309', slug_postagens: 'jj', emitir_nfse: false, observacoes: 'Loja própria de óculos (JJ).' });
  await cli({ nome: 'Brasil Visão Cidadã', tipo: 'interno', cor: '#7C3AED', slug_postagens: 'bvc', emitir_nfse: false });
  await cli({ nome: 'Cobrança Seven', tipo: 'interno', cor: '#475569', emitir_nfse: false, observacoes: 'Inadimplência do crediário da ótica Seven.' });
  await cli({ nome: 'Líderes Seven', tipo: 'interno', cor: '#0891B2', emitir_nfse: false });

  // Clientes externos
  const aritana = await cli({ nome: 'Aritana Semijoias', tipo: 'externo', status: 'implantacao', cor: '#A16207', slug_postagens: 'aritana', slug_portal: 'aritana', observacoes: 'Ecossistema completo (consultoras, consignado, lojas, eventos). A Aritana é dona do sistema e do código, paga os serviços externos e tem 12 meses de suporte. Usa Widezap em conta própria e o Wide Leads.' });
  const mercearia = await cli({ nome: 'Mercearia Saudável', tipo: 'externo', status: 'ativo', cor: '#4D7C0F', instagram: '@mercearia__saudavel', slug_postagens: 'mercearia', slug_portal: 'mercearia', observacoes: 'Pacco, suplementos, shakes e sorvetes. Quinta Saudável toda quinta (pães Vida Leve). Planejamento mensal enviado 10 dias antes do mês.' });
  const soul = await cli({ nome: 'Soul Muscle', tipo: 'externo', status: 'ativo', cor: '#6D28D9', razao_social: 'Soul Muscle Comércio e Indústria Ltda', cnpj: '50558897000141', email: 'alo@soulmuscle.com', slug_postagens: 'soul', slug_portal: 'soul', observacoes: 'Soul ERP (erp.wideic.com) vendido como SaaS de revenda; matriz licenciadora.' });
  const martins = await cli({ nome: 'Martins Autopeças', tipo: 'externo', status: 'ativo', cor: '#DC2626', slug_postagens: 'martins', slug_portal: 'martins' });
  const vila = await cli({ nome: 'Clínica Vila Médica', tipo: 'externo', status: 'implantacao', cor: '#0D9488', slug_portal: 'vilamedica', observacoes: 'Donos idosos: materiais e telas bem intuitivos. Usa Widezap (inbox da Patricia). Agente de IA não agenda: atende, entende a especialidade e cria tarefa para a equipe.' });

  await q(`insert into contatos (cliente_id, nome, telefone, aprova_conteudo, envia_material) values ($1,'Maria Tereza','5584999534282',true,true)`, [mercearia]);

  // Comercial
  await q(`insert into leads (nome, empresa, origem, interesse, etapa, observacoes) values ('Ótica Visão Popular','Ótica Visão Popular','prospeccao','Ecossistema/sistema próprio (base VISIO), ~5 lojas, hoje no ssÓtica','negociacao','Valor negociado pessoalmente; materiais sem preço e sem marca VISIO/Wide. Dores: conciliação bancária e de cartões, exame de vista integrado, custo por cliente do marketing à venda.')`);

  // Projetos / implantações
  const proj = async (d: Record<string, unknown>) => {
    if (Array.isArray(d.modulos)) d.modulos = (d.modulos as string[]).map((nome) => ({ id: randomUUID(), nome, status: 'pendente' }));
    const cols = Object.keys(d);
    const r = await q1(`insert into projetos (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')}) returning id, tipo`, cols.map((c) => (typeof d[c] === 'object' ? JSON.stringify(d[c]) : d[c])));
    const { criarEtapas } = await import('../http/projetos.controller');
    await criarEtapas(r.id, r.tipo);
    if (d.status === 'suporte') await q(`update projeto_etapas set status='concluida' where projeto_id=$1`, [r.id]);
    return r.id as string;
  };
  await proj({ cliente_id: soul, nome: 'Soul ERP', modulos: ['NFC-e pela Focus NFe (CSC do ES via DT-e)', 'Pedidos B2B (pronta entrega / sob encomenda, aprovação da matriz)', 'Expedição com bipagem das etiquetas Ramuza e crédito por diferença de peso', 'Cadeia da entrega (link do entregador, assinatura, aceite automático)', 'Rotas Inteligentes (normal e expressa)', 'Fábricas parceiras como ERP próprio', 'Contratos de licenciamento com assinatura própria', 'Central de pagamentos (Asaas Pix/boleto + PagBank cartão)', 'Perfis de acesso da matriz', 'Manual do sistema por módulo', 'Front com a identidade da Soul Muscle'], tipo: 'sistema', status: 'andamento', subdominio: 'erp.wideic.com', repositorio: 'willopes2025/clever-qr-share (pasta erp/)', servidor: 'VPS Hostinger KVM 2', caminho_servidor: '/opt/soul-erp/erp', stack: 'NestJS + PostgreSQL/Prisma, React, Caddy (Docker)', integracoes: [{ nome: 'Focus NFe (NFC-e)', status: 'pendente' }, { nome: 'Asaas (Pix/boleto)', status: 'ok' }, { nome: 'PagBank (cartão)', status: 'pendente' }, { nome: 'Evolution API (WhatsApp)', status: 'pendente' }] });
  await proj({ cliente_id: aritana, nome: 'Sistema Aritana', modulos: ['Matriz, representantes, lojas e eventos', 'Captação → triagem → modelo de trabalho → contrato', 'Maleta consignada, limite de crédito e acerto (parcial/troca)', 'Revenda, consignado e afiliado com link', 'Comissão em rede', 'Catálogo e vitrine digital', 'Nota fiscal', 'Asaas com split (boleto da consultora)', 'Cobrança, multa e protesto (CRA21)', 'CRM e chat com WhatsApp (Evolution)', 'Multiagentes de IA (Vendas, Recrutamento, Revendedora) e orquestrador', 'App da consultora (APK)', 'Consulta Serasa e Assertiva (CPF)', 'Google Agenda/Meet', 'Fotos de catálogo com IA', 'Balanced scorecard e tarefas por responsável', 'Processos judiciais (Domicílio Judicial Eletrônico)', 'Migração do histórico do Jueri'], tipo: 'sistema', status: 'andamento', subdominio: 'aritana.wideic.com', repositorio: 'willopes2025/catalogo', servidor: 'VPS Hostinger KVM 2', stack: 'Ecossistema (matriz, representantes, lojas, eventos) + CRM', integracoes: [{ nome: 'Asaas (split)', status: 'pendente' }, { nome: 'Evolution API', status: 'pendente' }, { nome: 'Assertiva (CPF)', status: 'pendente' }, { nome: 'Serasa', status: 'pendente' }, { nome: 'Google Agenda/Meet', status: 'pendente' }, { nome: 'Claude + OpenAI (fotos)', status: 'pendente' }] , observacoes: 'Aritana dona do código; paga serviços externos; 12 meses de suporte.' });
  await proj({ cliente_id: mercearia, nome: 'Sistema Mercearia Saudável', modulos: ['Produtos, estoque e caixa', 'Shakes, sorvetes e insumos (perdas)', 'Clientes e preço de membro', 'Metas e quadro de gestão', 'Painel e TV', 'Financeiro (plano de contas, DRE competência e caixa)', 'Controle de ponto', 'App da cliente (Play Store/App Store)', 'Loja online, marketplaces e iFood', 'Câmeras com IA (entrada e conversão)'], tipo: 'sistema', status: 'andamento', subdominio: 'mercearia.wideic.com', repositorio: 'willopes2025/merceariasaudavel', servidor: 'VPS Hostinger KVM 2', stack: 'Base do VISIO', observacoes: 'Fase 1: produtos, estoque e caixa, shakes e insumos, clientes e preço de membro, metas, painel e TV.' });
  await proj({ cliente_id: mercearia, nome: 'Conteúdo Instagram — Mercearia', tipo: 'conteudo', status: 'suporte', subdominio: 'clientes.wideic.com/mercearia/', observacoes: '1 post por dia, temas que se revezam; vídeos/fotos da equipe da loja em alguns posts.' });
  await proj({ cliente_id: martins, nome: 'Martins Auto Peças', tipo: 'sistema', status: 'suporte', subdominio: 'martinsautopecas.wideic.com', servidor: 'VPS Hostinger KVM 2', observacoes: 'API em apimartinsautopecas.wideic.com. Blocos do Caddyfile só existem no servidor.' });
  await proj({ cliente_id: vila, nome: 'Sistema Clínica Vila Médica', modulos: ['Agenda e cadastro de pacientes (base ProDoctor)', 'Atendimento dos psicólogos (base Consultório.me)', 'Convênio e particular', 'Chat com Widezap', 'Agente de IA que atende e cria tarefa de agendamento', 'Disparos de confirmação de exame', 'Treinamento (telas bem simples)'], tipo: 'sistema', status: 'planejamento', observacoes: 'Base: funções do ProDoctor + Consultório.me, chat (Widezap) e IA de confirmações. Entrega prometida em 3 semanas; pagamento começa na entrega.' });
  await proj({ cliente_id: csv, nome: 'Reestruturação dos funis no Widezap (CSV, Seven, JJ)', tipo: 'crm', status: 'andamento', subdominio: 'zap.wideic.com' });
  await proj({ cliente_id: wide, nome: 'Wide Leads', tipo: 'saas', status: 'suporte', subdominio: 'leads.wideic.com', servidor: 'VPS Hostinger KVM 2', integracoes: [{ nome: 'Asaas', status: 'ok' }, { nome: 'Enriquecimento (IP fixo da VPS)', status: 'ok' }, { nome: 'Meta Ads', status: 'pendente' }] });
  await proj({ cliente_id: wide, nome: 'Widezap', tipo: 'saas', status: 'andamento', subdominio: 'zap.wideic.com', repositorio: 'willopes2025/clever-qr-share', observacoes: 'Saindo do Lovable: backend em Supabase próprio e site na VPS. Instagram/Messenger e voz (SIP/FreeSWITCH) em integração.' });
  await proj({ cliente_id: wide, nome: 'Wide Cobranças', tipo: 'saas', status: 'andamento', subdominio: 'cobrancas.wideic.com', repositorio: 'willopes2025/wide-cobrancas', servidor: 'VPS Hostinger KVM 2', caminho_servidor: '/opt/wide-cobrancas' });
  await proj({ cliente_id: wide, nome: 'Hub Wide (este sistema)', tipo: 'sistema', status: 'andamento', subdominio: 'hub.wideic.com', repositorio: 'willopes2025/wide', servidor: 'VPS Hostinger KVM 2', caminho_servidor: '/opt/wide-hub' });

  // Contrato em rascunho da Vila Médica (proposta já feita)
  await q(
    `insert into contratos (cliente_id, titulo, tipo, servicos, valor_mensal_centavos, valor_total_centavos, parcelas, meses_suporte, apos_fim, renovacao, status)
     values ($1,'Sistema de gestão com chat e IA — Clínica Vila Médica','sistema',$2,120000,1440000,12,12,'R$ 250,00 por mês de manutenção ou pagamento por hora','manual','rascunho')`,
    [vila, JSON.stringify([{ nome: 'Sistema de gestão da clínica com chat, IA e disparos de confirmação de exame', valor_centavos: 120000, modelo: 'mensal' }])],
  );
  await q(`insert into contratos (cliente_id, titulo, tipo, meses_suporte, custos_externos, custos_externos_obs, status) values ($1,'Ecossistema Aritana Semijoias','sistema',12,'cliente','Aritana paga direto hospedagem e APIs','rascunho')`, [aritana]);

  // Produtos SaaS
  await q(`insert into saas_assinaturas (produto, cliente_id, nome, status) values ('widezap',$1,'Aritana (conta própria)','ativa'), ('widezap',$2,'Clínica Vila Médica','ativa'), ('wide_leads',$1,'Aritana','ativa')`, [aritana, vila]);

  // Planejamento de dezembro da Mercearia
  await q(`insert into conteudo_planos (cliente_id, mes, temas, frequencia, status, enviar_ate, link_externo) values ($1,'2026-12','["Quinta Saudável"]','1 post por dia, 4 temas que se revezam','enviado','2026-11-21','https://clientes.wideic.com/mercearia/')`, [mercearia]);

  // Custos (preencha os valores)
  await q(`insert into custos (cliente_id, categoria, descricao, valor_centavos, recorrente, observacoes) values
    (null,'servidor','VPS Hostinger KVM 2 (srv1949877) — ERP, Aritana, Mercearia, Martins, Cobranças, Hub',0,true,'Preencha o valor mensal'),
    (null,'servidor','Droplet DigitalOcean (n8n, MinIO)',0,true,'Preencha o valor mensal'),
    (null,'ia','ElevenLabs (voz e trilha dos criativos)',0,true,'Preencha o valor mensal'),
    ($1,'enriquecimento','Pacote de enriquecimento: 1.500 consultas',18000,false,'Usado no Wide Leads e no Wide Cobranças')`, [wide]);

  await q(`insert into atividades (cliente_id, tipo, texto) select id, 'sistema', 'Cliente importado na criação do Hub Wide' from clientes`);
  console.log('Dados iniciais da Wide carregados.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
