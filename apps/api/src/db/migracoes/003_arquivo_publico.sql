-- Artes enviadas pelo Hub ficam com link público fixo (para a cliente ver e o servidor de Postagens baixar).
alter table arquivos add column publico boolean not null default false;
