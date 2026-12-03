-- Hub Wide — sistema interno da Wide Inteligência Comercial.
-- Valores em centavos inteiros. Datas sem hora em "date"; eventos em timestamptz.

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------ acesso
create table usuarios (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  email text not null unique,
  senha_hash text not null,
  ativo boolean not null default true,
  tentativas integer not null default 0,
  bloqueado_ate timestamptz,
  criado_em timestamptz not null default now()
);

-- Configurações e chaves de integração (valores sensíveis selados com AES-GCM).
create table config (
  chave text primary key,
  valor jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

-- Chaves de API (MCP do Hub, entrada de chamados). Guardada só como sha256.
create table api_chaves (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  hash text not null unique,
  prefixo text not null,
  ativa boolean not null default true,
  usada_em timestamptz,
  criado_em timestamptz not null default now()
);

-- ------------------------------------------------------------------ catálogo de serviços
create table servicos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'outro' check (tipo in ('sistema','crm','automacao','conteudo','trafego','saas','consultoria','leads','outro')),
  modelo text not null default 'mensal' check (modelo in ('projeto','mensal','hora')),
  preco_centavos integer,
  descricao text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

-- ------------------------------------------------------------------ clientes
create table clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  -- interno: operações do próprio grupo (Seven, CSV, JJ...) | externo: cliente pagante
  tipo text not null default 'externo' check (tipo in ('interno','externo')),
  status text not null default 'ativo' check (status in ('ativo','implantacao','pausado','encerrado')),
  razao_social text,
  cnpj text unique,
  cnae text,
  situacao text,
  endereco jsonb not null default '{}'::jsonb,
  socios jsonb not null default '[]'::jsonb,
  telefone text,
  email text,
  whatsapp_aprovacao text,
  cor text not null default '#D0121B',
  -- ficha da marca: cores, fontes, logo, tom de voz, links, observações
  marca jsonb not null default '{}'::jsonb,
  instagram text,
  slug_postagens text,
  -- página de aprovação: clientes.wideic.com/<slug_portal>/
  slug_portal text unique,
  asaas_customer_id text,
  emitir_nfse boolean not null default true,
  observacoes text,
  cliente_desde date,
  criado_em timestamptz not null default now()
);

create table contatos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  nome text not null,
  cargo text,
  telefone text,
  email text,
  aprova_conteudo boolean not null default false,
  financeiro boolean not null default false,
  acesso_portal boolean not null default false,
  envia_material boolean not null default false,
  criado_em timestamptz not null default now()
);
create index contatos_cliente_idx on contatos(cliente_id);

-- ------------------------------------------------------------------ comercial
create table leads (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  empresa text,
  cnpj text,
  telefone text,
  email text,
  origem text not null default 'outro' check (origem in ('site','instagram','whatsapp','indicacao','wideleads','anuncio','evento','prospeccao','outro')),
  interesse text,
  etapa text not null default 'novo' check (etapa in ('novo','contato','diagnostico','proposta','negociacao','ganho','perdido')),
  valor_estimado_centavos integer,
  proxima_acao text,
  proxima_acao_em date,
  motivo_perda text,
  observacoes text,
  cliente_id uuid references clientes(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table propostas (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references leads(id) on delete set null,
  cliente_id uuid references clientes(id) on delete set null,
  titulo text not null,
  -- [{servico, descricao, quantidade, valor_centavos, modelo}]
  itens jsonb not null default '[]'::jsonb,
  conteudo text,
  mostrar_preco boolean not null default true,
  valor_total_centavos integer not null default 0,
  validade date,
  status text not null default 'rascunho' check (status in ('rascunho','enviada','aceita','recusada')),
  pdf_url text,
  video_url text,
  token text not null unique default encode(gen_random_bytes(16), 'hex'),
  enviada_em timestamptz,
  respondida_em timestamptz,
  criado_em timestamptz not null default now()
);

-- ------------------------------------------------------------------ contratos
create table contrato_modelos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'mensalidade' check (tipo in ('projeto','mensalidade','sistema','conteudo','trafego','aditivo','outro')),
  corpo text not null,
  criado_em timestamptz not null default now()
);

create table contratos (
  id uuid primary key default gen_random_uuid(),
  numero serial,
  cliente_id uuid not null references clientes(id) on delete restrict,
  proposta_id uuid references propostas(id) on delete set null,
  modelo_id uuid references contrato_modelos(id) on delete set null,
  contrato_pai_id uuid references contratos(id) on delete set null, -- aditivo
  titulo text not null,
  tipo text not null default 'mensalidade' check (tipo in ('projeto','mensalidade','sistema','conteudo','trafego','aditivo','outro')),
  corpo text,
  servicos jsonb not null default '[]'::jsonb,
  valor_mensal_centavos integer,
  valor_total_centavos integer,
  parcelas integer,
  dia_vencimento integer check (dia_vencimento between 1 and 28),
  inicio date,
  fim date,
  renovacao text not null default 'manual' check (renovacao in ('automatica','manual','nao_renova')),
  meses_suporte integer,
  -- o que acontece depois do fim (ex.: "R$ 250/mês de manutenção ou pagamento por hora")
  apos_fim text,
  valor_hora_centavos integer,
  -- quem paga hospedagem, APIs e serviços externos
  custos_externos text not null default 'wide' check (custos_externos in ('wide','cliente','dividido')),
  custos_externos_obs text,
  status text not null default 'rascunho' check (status in ('rascunho','aguardando_assinatura','ativo','encerrado','cancelado')),
  token text not null unique default encode(gen_random_bytes(16), 'hex'),
  -- assinatura eletrônica própria: {nome, documento, email, telefone, ip, navegador, em, canal, hash}
  assinatura_cliente jsonb,
  assinatura_wide jsonb,
  codigo_hash text,
  codigo_expira timestamptz,
  codigo_tentativas integer not null default 0,
  enviado_em timestamptz,
  assinado_em timestamptz,
  criado_em timestamptz not null default now()
);
create index contratos_cliente_idx on contratos(cliente_id);

-- ------------------------------------------------------------------ implantações / projetos
create table projetos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  contrato_id uuid references contratos(id) on delete set null,
  nome text not null,
  tipo text not null default 'sistema' check (tipo in ('sistema','crm','automacao','conteudo','trafego','saas','outro')),
  status text not null default 'planejamento' check (status in ('planejamento','andamento','homologacao','treinamento','entregue','suporte','pausado','cancelado')),
  inicio date,
  prazo date,
  entregue_em date,
  fim_suporte date,
  -- inventário técnico
  repositorio text,
  subdominio text,
  servidor text,
  caminho_servidor text,
  stack text,
  -- [{nome, status: pendente|ok|erro, obs}]
  integracoes jsonb not null default '[]'::jsonb,
  observacoes text,
  criado_em timestamptz not null default now()
);
create index projetos_cliente_idx on projetos(cliente_id);

create table projeto_etapas (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references projetos(id) on delete cascade,
  nome text not null,
  ordem integer not null default 0,
  status text not null default 'pendente' check (status in ('pendente','andamento','concluida')),
  prazo date,
  concluida_em date,
  observacoes text
);
create index projeto_etapas_idx on projeto_etapas(projeto_id, ordem);

-- ------------------------------------------------------------------ conteúdo
create table conteudo_planos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  -- temas/pilares que se revezam
  temas jsonb not null default '[]'::jsonb,
  frequencia text,
  status text not null default 'rascunho' check (status in ('rascunho','enviado','ajustes','aprovado')),
  enviar_ate date,
  enviado_em timestamptz,
  aprovado_em timestamptz,
  comentario_cliente text,
  link_externo text,
  token text not null unique default encode(gen_random_bytes(16), 'hex'),
  criado_em timestamptz not null default now(),
  unique (cliente_id, mes)
);

create table conteudo_posts (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  plano_id uuid references conteudo_planos(id) on delete cascade,
  data date not null,
  hora text,
  tema text,
  formato text not null default 'feed' check (formato in ('feed','carrossel','reels','story','video','texto')),
  titulo text not null,
  roteiro text,
  legenda text,
  precisa_equipe boolean not null default false,
  status text not null default 'planejado' check (status in ('planejado','producao','aprovacao','ajuste','aprovado','agendado','publicado','cancelado')),
  -- URLs das artes (imagens/vídeos)
  artes jsonb not null default '[]'::jsonb,
  link_aprovacao text,
  plataformas jsonb not null default '["instagram"]'::jsonb,
  comentario_cliente text,
  enviado_aprovacao_em timestamptz,
  aprovado_em timestamptz,
  agendado_para timestamptz,
  publicado_em timestamptz,
  postagem_ref text,
  token text not null unique default encode(gen_random_bytes(16), 'hex'),
  criado_em timestamptz not null default now()
);
create index posts_cliente_data_idx on conteudo_posts(cliente_id, data);

create table aprovacoes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references conteudo_posts(id) on delete cascade,
  plano_id uuid references conteudo_planos(id) on delete cascade,
  acao text not null check (acao in ('enviado','aprovado','ajuste','comentario')),
  comentario text,
  autor text,
  em timestamptz not null default now()
);

-- Material que a equipe do cliente precisa mandar (fotos/vídeos para humanizar)
create table pedidos_material (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  post_id uuid references conteudo_posts(id) on delete set null,
  descricao text not null,
  prazo date,
  status text not null default 'pendente' check (status in ('pendente','recebido','usado','cancelado')),
  criado_em timestamptz not null default now()
);

create table arquivos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes(id) on delete cascade,
  pedido_id uuid references pedidos_material(id) on delete set null,
  chamado_id uuid,
  nome text not null,
  caminho text not null,
  tipo text,
  tamanho integer,
  enviado_por text,
  criado_em timestamptz not null default now()
);

-- ------------------------------------------------------------------ tráfego pago
create table campanhas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  nome text not null,
  plataforma text not null default 'meta' check (plataforma in ('meta','google','tiktok','outra')),
  objetivo text,
  status text not null default 'planejada' check (status in ('planejada','ativa','pausada','encerrada')),
  verba_total_centavos integer,
  inicio date,
  fim date,
  investido_centavos integer not null default 0,
  impressoes integer not null default 0,
  cliques integer not null default 0,
  resultados integer not null default 0,
  resultado_nome text default 'leads',
  observacoes text,
  criado_em timestamptz not null default now()
);

-- ------------------------------------------------------------------ suporte
create table chamados (
  id uuid primary key default gen_random_uuid(),
  numero serial,
  cliente_id uuid references clientes(id) on delete set null,
  projeto_id uuid references projetos(id) on delete set null,
  titulo text not null,
  descricao text,
  solicitante text,
  contato text,
  origem text not null default 'manual' check (origem in ('whatsapp','email','portal','manual','ia','api')),
  categoria text not null default 'duvida' check (categoria in ('erro','duvida','melhoria','financeiro','acesso','conteudo','outro')),
  prioridade text not null default 'media' check (prioridade in ('baixa','media','alta','urgente')),
  status text not null default 'aberto' check (status in ('aberto','andamento','aguardando_cliente','resolvido','fechado')),
  prazo_resposta timestamptz,
  primeira_resposta_em timestamptz,
  resolvido_em timestamptz,
  token text not null unique default encode(gen_random_bytes(16), 'hex'),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table chamado_mensagens (
  id uuid primary key default gen_random_uuid(),
  chamado_id uuid not null references chamados(id) on delete cascade,
  autor text not null check (autor in ('wide','cliente','sistema')),
  nome text,
  texto text not null,
  interna boolean not null default false,
  em timestamptz not null default now()
);

create table horas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  projeto_id uuid references projetos(id) on delete set null,
  chamado_id uuid references chamados(id) on delete set null,
  data date not null default current_date,
  minutos integer not null check (minutos > 0),
  descricao text not null,
  faturavel boolean not null default false,
  valor_hora_centavos integer,
  cobranca_id uuid,
  criado_em timestamptz not null default now()
);

-- ------------------------------------------------------------------ financeiro
create table recorrencias (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete cascade,
  contrato_id uuid references contratos(id) on delete set null,
  descricao text not null,
  valor_centavos integer not null check (valor_centavos > 0),
  dia_vencimento integer not null default 10 check (dia_vencimento between 1 and 28),
  inicio date not null default current_date,
  fim date,
  parcelas_total integer,
  ativa boolean not null default true,
  emitir_nfse boolean not null default true,
  -- quantos dias antes do vencimento a cobrança é gerada e enviada
  dias_antes integer not null default 10,
  ultima_competencia text,
  criado_em timestamptz not null default now()
);

create table cobrancas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references clientes(id) on delete restrict,
  contrato_id uuid references contratos(id) on delete set null,
  recorrencia_id uuid references recorrencias(id) on delete set null,
  competencia text,
  descricao text not null,
  valor_centavos integer not null check (valor_centavos > 0),
  vencimento date not null,
  status text not null default 'pendente' check (status in ('pendente','enviada','paga','atrasada','cancelada')),
  forma text,
  asaas_id text unique,
  link_pagamento text,
  pix_copia_cola text,
  pago_em date,
  valor_pago_centavos integer,
  nfse_status text check (nfse_status in ('agendada','emitida','erro','cancelada')),
  nfse_id text,
  nfse_url text,
  nfse_erro text,
  observacoes text,
  criado_em timestamptz not null default now(),
  unique (recorrencia_id, competencia)
);
create index cobrancas_venc_idx on cobrancas(status, vencimento);

create table custos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes(id) on delete set null,
  projeto_id uuid references projetos(id) on delete set null,
  categoria text not null default 'outro' check (categoria in ('servidor','api','ia','enriquecimento','ferramenta','trafego','freelancer','imposto','outro')),
  descricao text not null,
  valor_centavos integer not null default 0,
  recorrente boolean not null default false,
  competencia text,
  data date,
  quem_paga text not null default 'wide' check (quem_paga in ('wide','cliente')),
  observacoes text,
  criado_em timestamptz not null default now()
);

-- ------------------------------------------------------------------ produtos SaaS
create table saas_assinaturas (
  id uuid primary key default gen_random_uuid(),
  produto text not null check (produto in ('wide_leads','widezap','cerebro_wide','wide_cobrancas','outro')),
  cliente_id uuid references clientes(id) on delete set null,
  nome text not null,
  plano text,
  valor_mensal_centavos integer not null default 0,
  status text not null default 'ativa' check (status in ('teste','ativa','inadimplente','cancelada')),
  inicio date,
  cancelado_em date,
  observacoes text,
  criado_em timestamptz not null default now()
);

-- ------------------------------------------------------------------ cofre de acessos
create table cofre (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes(id) on delete cascade,
  servico text not null,
  url text,
  usuario text,
  senha_selada text,
  observacoes text,
  ultimo_acesso_em timestamptz,
  criado_em timestamptz not null default now()
);

-- ------------------------------------------------------------------ tarefas e histórico
create table tarefas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references clientes(id) on delete cascade,
  projeto_id uuid references projetos(id) on delete cascade,
  chamado_id uuid references chamados(id) on delete cascade,
  titulo text not null,
  descricao text,
  prazo timestamptz,
  prioridade text not null default 'media' check (prioridade in ('baixa','media','alta','urgente')),
  status text not null default 'aberta' check (status in ('aberta','feita','cancelada')),
  origem text not null default 'manual',
  chave_origem text unique,
  feita_em timestamptz,
  criado_em timestamptz not null default now()
);

create table atividades (
  id bigserial primary key,
  cliente_id uuid references clientes(id) on delete cascade,
  tipo text not null,
  texto text not null,
  ref_tipo text,
  ref_id uuid,
  em timestamptz not null default now()
);
create index atividades_cliente_idx on atividades(cliente_id, em desc);

-- Acesso do cliente ao portal: e-mail + código de 6 dígitos
create table portal_codigos (
  id uuid primary key default gen_random_uuid(),
  contato_id uuid not null references contatos(id) on delete cascade,
  codigo_hash text not null,
  expira_em timestamptz not null,
  tentativas integer not null default 0,
  usado boolean not null default false,
  criado_em timestamptz not null default now()
);

create table envios_log (
  id bigserial primary key,
  canal text not null,
  destino text not null,
  assunto text,
  ok boolean not null,
  erro text,
  em timestamptz not null default now()
);
