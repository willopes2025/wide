-- Redes sociais: retrato diário de cada conta (Instagram / Página do Facebook) e dos anúncios.
alter table clientes add column meta_ad_account text; -- act_123... (anúncios do cliente)

create table social_metricas (
  id bigserial primary key,
  cliente_id uuid references clientes(id) on delete cascade,
  empresa_slug text not null,
  plataforma text not null check (plataforma in ('instagram','facebook','anuncios')),
  conta_externa text not null,
  nome text,
  data date not null,
  seguidores integer,
  publicacoes integer,
  alcance_28 integer,
  visitas_perfil_28 integer,
  interacoes_28 integer,
  engajamento_medio numeric,
  -- dados completos (últimos posts com métricas, campanhas etc.)
  dados jsonb not null default '{}'::jsonb,
  erro text,
  atualizado_em timestamptz not null default now(),
  unique (plataforma, conta_externa, data)
);
create index social_metricas_cliente_idx on social_metricas(cliente_id, data desc);
