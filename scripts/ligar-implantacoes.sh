#!/usr/bin/env bash
# Liga a tela de Implantação da Aritana e da Mercearia ao Hub (mesma chave nos dois lados) e atualiza os três sistemas.
#   bash /opt/wide-hub/scripts/ligar-implantacoes.sh
set -euo pipefail
chave_de() { # $1 = .env ; reaproveita a chave se já existir
  if grep -q '^HUB_CHAVE=' "$1"; then grep '^HUB_CHAVE=' "$1" | cut -d= -f2-; else k=$(openssl rand -hex 24); printf '\nHUB_CHAVE=%s\n' "$k" >> "$1"; echo "$k"; fi
}
KA=$(chave_de /opt/aritana/.env)
KM=$(chave_de /opt/mercearia/.env)

echo "▶ Aritana"; bash /opt/aritana/infra/instalar-vps.sh > /tmp/aritana-deploy.log 2>&1 || { tail -20 /tmp/aritana-deploy.log; exit 1; }
echo "▶ Mercearia"; (cd /opt/mercearia && ./scripts/atualizar.sh > /tmp/mercearia-deploy.log 2>&1) || { tail -20 /tmp/mercearia-deploy.log; exit 1; }

UA=https://aritana.wideic.com/api/hub/implantacao
UM=https://mercearia.wideic.com/v1/hub/implantacao
for i in $(seq 1 40); do curl -fsS -H "x-hub-chave: $KA" $UA >/dev/null 2>&1 && break; sleep 3; done
for i in $(seq 1 40); do curl -fsS -H "x-hub-chave: $KM" $UM >/dev/null 2>&1 && break; sleep 3; done
echo "Aritana: $(curl -sS -H "x-hub-chave: $KA" $UA | head -c 120)"
echo "Mercearia: $(curl -sS -H "x-hub-chave: $KM" $UM | head -c 120)"

PA=$(docker exec wide-hub-db-1 psql -U wide -d wide_hub -tAc "select id from projetos where nome ilike '%Aritana%' order by criado_em limit 1")
PM=$(docker exec wide-hub-db-1 psql -U wide -d wide_hub -tAc "select id from projetos where nome ilike '%Mercearia%' order by criado_em limit 1")
docker exec wide-hub-db-1 psql -U wide -d wide_hub -c "insert into projeto_pontes (projeto_id,url,chave) values ('$PA','$UA','$KA'),('$PM','$UM','$KM') on conflict (projeto_id) do update set url=excluded.url, chave=excluded.chave, erro=null"
echo "FIM-LIGAR"
