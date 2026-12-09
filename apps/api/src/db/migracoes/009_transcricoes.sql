-- Transcrição de áudios enviados à mão (baixados de outros sistemas). O áudio não fica guardado, só o texto.
create table transcricoes (
  id uuid primary key default gen_random_uuid(),
  arquivo text not null,
  titulo text,
  cliente_id uuid references clientes(id) on delete set null,
  status text not null default 'fila' check (status in ('fila','andamento','feita','falhou')),
  erro text,
  texto text,
  segundos int,
  provedor text,
  criado_em timestamptz not null default now(),
  feita_em timestamptz
);
create index on transcricoes (criado_em desc);
