-- Ponte com a tela de Implantação de cada sistema de cliente (Aritana, Mercearia...):
-- o Hub lê os passos no mesmo formato do site e marca a situação lá. A chave nunca sai para a tela.
create table projeto_pontes (
  projeto_id uuid primary key references projetos(id) on delete cascade,
  url text not null,          -- ex.: https://aritana.wideic.com/api/hub/implantacao
  chave text not null,        -- HUB_CHAVE do .env do sistema
  retrato jsonb,              -- última leitura {sistema, tela, feitos, total, grupos, opcoes}
  lido_em timestamptz,
  erro text
);
