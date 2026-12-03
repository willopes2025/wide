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

echo "==> Construindo e subindo"
docker compose -f docker-compose.prod.yml up -d --build

for i in $(seq 1 60); do curl -fs http://127.0.0.1:3020/v1/saude >/dev/null && OK=1 && break; sleep 3; done
if [ "${OK:-0}" != 1 ]; then docker compose -f docker-compose.prod.yml logs --tail 50 hub-app; exit 1; fi

CADDYFILE=$(docker inspect "$PROXY" -f '{{range .Mounts}}{{if eq .Destination "/etc/caddy/Caddyfile"}}{{.Source}}{{end}}{{end}}')
[ -z "$CADDYFILE" ] && CADDYFILE="$(docker inspect "$PROXY" -f '{{range .Mounts}}{{if eq .Destination "/etc/caddy"}}{{.Source}}{{end}}{{end}}')/Caddyfile"
[ -f "$CADDYFILE" ] || { echo "ERRO: Caddyfile não encontrado"; exit 1; }
BACKUP="$CADDYFILE.antes-hub-$(date +%Y%m%d%H%M%S)"
cp "$CADDYFILE" "$BACKUP"
MUDOU=0

# hub.wideic.com: o painel inteiro
if ! grep -q '^hub.wideic.com' "$CADDYFILE"; then
  printf '\nhub.wideic.com {\n\treverse_proxy wide-hub-app-1:3000\n}\n' >> "$CADDYFILE"; MUDOU=1
fi

# clientes.wideic.com: só /portal, /v1 e /hub-assets vão para o Hub; o resto (páginas de aprovação antigas) continua igual
if ! grep -q 'hubwide' "$CADDYFILE"; then
  if grep -q '^clientes.wideic.com' "$CADDYFILE"; then
    sed -i '/^clientes.wideic.com[^{]*{/a\	@hubwide path /portal /portal/* /v1/* /hub-assets/*\n\treverse_proxy @hubwide wide-hub-app-1:3000' "$CADDYFILE"
  else
    printf '\nclientes.wideic.com {\n\t@hubwide path /portal /portal/* /v1/* /hub-assets/*\n\treverse_proxy @hubwide wide-hub-app-1:3000\n}\n' >> "$CADDYFILE"
  fi
  MUDOU=1
fi

if [ "$MUDOU" = 1 ]; then
  if docker exec "$PROXY" caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1; then
    docker exec "$PROXY" caddy reload --config /etc/caddy/Caddyfile
    echo "==> Caddy recarregado (cópia anterior: $BACKUP)"
  else
    echo "ERRO: Caddyfile inválido; voltando a cópia."; cp "$BACKUP" "$CADDYFILE"; docker exec "$PROXY" caddy validate --config /etc/caddy/Caddyfile; exit 1
  fi
fi
echo "==> Pronto: https://hub.wideic.com  ·  portal: https://clientes.wideic.com/portal"
