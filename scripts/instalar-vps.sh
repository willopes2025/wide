#!/usr/bin/env bash
# Instala ou atualiza o Hub Wide na VPS (mesma do Soul ERP).
# Uso: cd /opt/wide-hub && bash scripts/instalar-vps.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PROXY=erp-proxy-1

echo "==> Atualizando o código"
git pull --ff-only || true

if ! docker ps --format '{{.Names}}' | grep -qx "$PROXY"; then
  echo "ERRO: não achei o container do Caddy ($PROXY)."; exit 1
fi
REDE=$(docker inspect "$PROXY" -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' | awk '{print $1}')

if [ ! -f .env ]; then
  SENHA=$(openssl rand -base64 12 | tr -d '/+=')
  cat > .env <<EOT
DB_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 32)
SEGREDO_CHAVE=$(openssl rand -hex 32)
PUBLIC_URL=https://hub.wideic.com
PORTAL_URL=https://clientes.wideic.com
SEED_ADMIN_EMAIL=contato@wideic.com
SEED_ADMIN_SENHA=$SENHA
PROXY_NETWORK=$REDE
EOT
  chmod 600 .env
  echo "==> Senha inicial do painel (contato@wideic.com): $SENHA"
fi
mkdir -p dados backups
grep -q '^EVOLUTION_KEY=' .env || echo "EVOLUTION_KEY=$(openssl rand -hex 24)" >> .env

# Liga o Hub ao servidor de Postagens (mesma VPS): chave dos tokens e chave do MCP.
SOC=/opt/wide-social-mcp/.env
if [ -f "$SOC" ]; then
  grep -q '^SOCIAL_KEY=' .env || echo "SOCIAL_KEY=$(grep '^ENCRYPTION_KEY=' $SOC | cut -d= -f2-)" >> .env
  grep -q '^POSTAGENS_TOKEN=' .env || echo "POSTAGENS_TOKEN=$(grep '^MCP_API_KEY=' $SOC | cut -d= -f2-)" >> .env
  grep -q '^GRAPH_VERSION=' .env || echo "GRAPH_VERSION=$(grep '^GRAPH_VERSION=' $SOC | cut -d= -f2- || echo v25.0)" >> .env
fi

echo "==> Banco do WhatsApp (Evolution)"
docker compose -f docker-compose.prod.yml up -d db
for i in $(seq 1 30); do docker compose -f docker-compose.prod.yml exec -T db pg_isready -q && break; sleep 2; done
docker compose -f docker-compose.prod.yml exec -T db psql -U wide -d wide_hub -tc "select 1 from pg_database where datname='evolution'" | grep -q 1 \
  || docker compose -f docker-compose.prod.yml exec -T db psql -U wide -d wide_hub -c "create database evolution"

echo "==> Construindo e subindo"
docker compose -f docker-compose.prod.yml up -d --build

for i in $(seq 1 60); do curl -fs http://127.0.0.1:3020/v1/saude >/dev/null && OK=1 && break; sleep 3; done
if [ "${OK:-0}" != 1 ]; then docker compose -f docker-compose.prod.yml logs --tail 50 hub-app; exit 1; fi

CADDYFILE=$(docker inspect "$PROXY" -f '{{range .Mounts}}{{if eq .Destination "/etc/caddy/Caddyfile"}}{{.Source}}{{end}}{{end}}')
[ -z "$CADDYFILE" ] && CADDYFILE="$(docker inspect "$PROXY" -f '{{range .Mounts}}{{if eq .Destination "/etc/caddy"}}{{.Source}}{{end}}{{end}}')/Caddyfile"
[ -f "$CADDYFILE" ] || { echo "ERRO: Caddyfile não encontrado"; exit 1; }
BACKUP="$CADDYFILE.antes-hub-$(date +%Y%m%d%H%M%S)"
cp "$CADDYFILE" "$BACKUP"

# Edita o Caddyfile NO MESMO ARQUIVO (sem sed -i nem cp por cima): o Caddy roda em Docker com o arquivo
# montado, e trocar o arquivo faz o container continuar vendo a versão antiga.
MUDOU=$(python3 - "$CADDYFILE" <<'PY'
import re, sys
p = sys.argv[1]
s = open(p).read()
novo = s
if not re.search(r'^hub\.wideic\.com', novo, re.M):
    novo += '\nhub.wideic.com {\n\treverse_proxy wide-hub-app-1:3000\n}\n'
# clientes.wideic.com: só /portal, /v1 e /hub-assets vão para o Hub (num handle, para ganhar do "handle" geral
# que serve as páginas de aprovação antigas).
if 'hubwide' not in novo:
    bloco = '\t@hubwide path /portal /portal/* /v1/* /hub-assets/*\n\thandle @hubwide {\n\t\treverse_proxy wide-hub-app-1:3000\n\t}\n'
    if re.search(r'^clientes\.wideic\.com[^{]*\{\n', novo, re.M):
        novo = re.sub(r'^(clientes\.wideic\.com[^{]*\{\n)', lambda m: m.group(1) + bloco, novo, count=1, flags=re.M)
    else:
        novo += '\nclientes.wideic.com {\n' + bloco + '}\n'
if novo != s:
    with open(p, 'r+') as f:
        f.seek(0); f.write(novo); f.truncate()
    print(1)
else:
    print(0)
PY
)

if [ "$MUDOU" = 1 ]; then
  if docker exec "$PROXY" caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1; then
    docker exec "$PROXY" caddy reload --config /etc/caddy/Caddyfile
    echo "==> Caddy recarregado (cópia anterior: $BACKUP)"
  else
    echo "ERRO: Caddyfile inválido; voltando a cópia."; cat "$BACKUP" > "$CADDYFILE"; docker exec "$PROXY" caddy validate --config /etc/caddy/Caddyfile; exit 1
  fi
fi
echo "==> Pronto: https://hub.wideic.com  ·  portal: https://clientes.wideic.com/portal"
