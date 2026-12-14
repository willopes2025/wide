-- Vigia do WhatsApp: registra quando o número cai e volta (para achar a causa) e até onde as mensagens foram conferidas.
create table wa_quedas (
  id bigserial primary key,
  caiu_em timestamptz not null default now(),
  estado text,
  voltou_em timestamptz,
  recuperadas int
);
alter table wa_numero add column conferido_ate timestamptz;
