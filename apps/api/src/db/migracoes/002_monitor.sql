-- Status das implantações: o Hub confere se cada sistema está no ar e qual foi o último commit.
alter table projetos add column url_status text;          -- endereço conferido (padrão: https://<subdominio>)
alter table projetos add column monitorar boolean not null default true;
-- {online, codigo, ms, em, versao, erro, desde}
alter table projetos add column monitor jsonb not null default '{}'::jsonb;
-- {sha, mensagem, autor, em, branch, url, erro}
alter table projetos add column github jsonb not null default '{}'::jsonb;
-- Entregas/módulos que faltam para finalizar: [{id, nome, status: pendente|andamento|pronto, obs}]
alter table projetos add column modulos jsonb not null default '[]'::jsonb;
