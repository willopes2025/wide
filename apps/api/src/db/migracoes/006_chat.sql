-- Chat no modelo da Aritana: notas internas e respostas rápidas.
alter table wa_mensagens add column nota boolean not null default false;
create table respostas_rapidas (
  id uuid primary key default gen_random_uuid(),
  atalho text not null unique,
  texto text not null,
  criado_em timestamptz not null default now()
);
