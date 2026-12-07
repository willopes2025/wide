-- Fila de pendências de implantação de todas as lojas: urgente / importante / circunstancial.
create table fila_prioridades (
  projeto_id uuid not null references projetos(id) on delete cascade,
  chave text not null,                 -- 'sis:<chave do sistema>' ou 'hub:<id da entrega>'
  prioridade text not null check (prioridade in ('urgente','importante','circunstancial')),
  motivo text,
  manual boolean not null default false,  -- true = você escolheu (a IA não muda mais)
  adiado_ate date,
  atualizado_em timestamptz not null default now(),
  primary key (projeto_id, chave)
);
