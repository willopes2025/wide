-- CRM com WhatsApp: o número da Wide (QR code, Evolution) e as conversas ligadas a leads e clientes.
create table wa_numero (
  id uuid primary key default gen_random_uuid(),
  nome text not null default 'Wide',
  telefone text,
  nome_perfil text,
  estado text not null default 'close',
  segredo text not null default encode(gen_random_bytes(18), 'hex'),
  conectado_em timestamptz,
  criado_em timestamptz not null default now()
);

create table wa_conversas (
  id uuid primary key default gen_random_uuid(),
  telefone text not null unique,
  nome text,
  lead_id uuid references leads(id) on delete set null,
  cliente_id uuid references clientes(id) on delete set null,
  contato_id uuid references contatos(id) on delete set null,
  nao_lidas integer not null default 0,
  ultima_em timestamptz,
  ultima_previa text,
  ultima_entrada_em timestamptz,
  fixada boolean not null default false,
  arquivada boolean not null default false,
  criado_em timestamptz not null default now()
);
create index wa_conversas_ultima_idx on wa_conversas(ultima_em desc nulls last);

create table wa_mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references wa_conversas(id) on delete cascade,
  id_externo text unique,
  minha boolean not null,
  tipo text not null default 'texto',
  texto text,
  midia_ref text,
  midia_caminho text,
  midia_mime text,
  midia_nome text,
  status text not null default 'enviada',
  erro text,
  cita_id_externo text,
  reacoes jsonb not null default '[]'::jsonb,
  apagada boolean not null default false,
  autor text,
  quando timestamptz not null default now()
);
create index wa_mensagens_conversa_idx on wa_mensagens(conversa_id, quando);
