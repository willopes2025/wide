-- Chamados abertos dentro dos sistemas dos clientes (ex.: Suporte da Wide na Mercearia): o Hub busca pela ponte
-- (a mesma da implantação) e guarda o id do chamado lá, para devolver número, situação e respostas.
alter table chamados add column if not exists externo_id text;
create unique index if not exists chamados_externo_idx on chamados (externo_id) where externo_id is not null;
alter table chamados drop constraint if exists chamados_origem_check;
alter table chamados add constraint chamados_origem_check check (origem in ('whatsapp','email','portal','manual','ia','api','sistema'));
