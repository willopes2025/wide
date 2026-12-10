-- Apresentação em HTML da proposta (link público em clientes.wideic.com/portal/p/<token>)
-- e registro de cada abertura: quando, quantas vezes, aparelho e tempo na página.
create table proposta_apresentacoes (
  proposta_id uuid primary key references propostas(id) on delete cascade,
  html text not null,
  atualizado_em timestamptz not null default now()
);

create table proposta_visitas (
  id uuid primary key default gen_random_uuid(),
  proposta_id uuid not null references propostas(id) on delete cascade,
  aberta_em timestamptz not null default now(),
  ultima_atividade_em timestamptz not null default now(),
  segundos integer not null default 0,
  ip text,
  user_agent text,
  dispositivo text,
  sistema text,
  navegador text
);
create index proposta_visitas_proposta on proposta_visitas (proposta_id, aberta_em desc);

alter table propostas
  add column visualizacoes integer not null default 0,
  add column primeira_visualizacao_em timestamptz,
  add column ultima_visualizacao_em timestamptz;
