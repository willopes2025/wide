# Imagem única: API em /v1, painel (hub.wideic.com) e portal (clientes.wideic.com/portal).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm -w @wide/hub-api run build && cp -r apps/api/src/db/migracoes apps/api/dist/db/ \
 && npm -w @wide/hub-web run build

FROM node:22-alpine
# ffmpeg: áudio/vídeo. yt-dlp (+python3): baixar o som de vídeos do YouTube para transcrever; usa o node como motor JS.
RUN apk add --no-cache ffmpeg python3 \
 && wget -qO /usr/local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
 && chmod +x /usr/local/bin/yt-dlp
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --no-audit --no-fund
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/web/dist apps/web/dist
COPY docker-entrypoint.sh /usr/local/bin/entrada
RUN chmod +x /usr/local/bin/entrada
ENV WEB_DIST=/app/apps/web/dist
ENV ARQUIVOS_DIR=/app/dados/arquivos
EXPOSE 3000
CMD ["entrada"]
