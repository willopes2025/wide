-- Grupos do WhatsApp no chat (só leitura e resposta; não viram lead e a IA de triagem não lê).
alter table wa_conversas add column grupo boolean not null default false;
