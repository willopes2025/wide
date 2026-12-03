#!/bin/sh
set -e
cd /app/apps/api
node dist/db/migrar.js
node dist/db/seed.js
exec node dist/main.js
