-- Identificador da conversa no WhatsApp (pode ser "@lid" em contas novas); usado para buscar o histórico.
alter table wa_conversas add column jid text;
