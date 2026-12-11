-- IA lê as conversas do WhatsApp conforme chegam e abre/atualiza tópicos no Suporte.
alter table chamados add column wa_conversa_id uuid references wa_conversas(id) on delete set null;
alter table chamados add column criado_pela_ia boolean not null default false;
create index chamados_wa_conversa_idx on chamados(wa_conversa_id);
alter table wa_conversas add column ia_lido_ate timestamptz;          -- até onde a IA já leu
alter table wa_conversas add column ia_ignorar boolean not null default false; -- você mandou não analisar (pessoal)
alter table wa_conversas add column ia_pessoal boolean not null default false; -- a IA achou que é conversa pessoal
alter table wa_mensagens add column transcricao text;                 -- áudio recebido, em texto
