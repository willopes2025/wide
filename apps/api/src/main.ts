import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { AppModule } from './app.module';
import { iniciarAgendador } from './servicos/agendador';
import { iniciarVigia } from './servicos/wa/vigia';
import { atualizarYtdlp, limparPresas } from './servicos/transcricao';

async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: true });
  app.setGlobalPrefix('v1');
  app.useBodyParser('json', { limit: '40mb' });
  app.set('trust proxy', true);
  // Em produção a mesma imagem serve o painel e o portal (build do web).
  const web = process.env.WEB_DIST ?? join(__dirname, '../../web/dist');
  if (existsSync(web)) {
    app.useStaticAssets(web, { index: false });
    const http = app.getHttpAdapter().getInstance();
    http.get(/^(?!\/v1\/).*/, (_req: unknown, res: { sendFile: (p: string) => void }) => res.sendFile(join(web, 'index.html')));
  } else {
    app.enableCors();
  }
  const porta = Number(process.env.PORT ?? 3000);
  const servidor = await app.listen(porta);
  // Envio de vídeos grandes pode passar de 5 min: sem limite de tempo por requisição.
  servidor.requestTimeout = 0;
  servidor.timeout = 0;
  console.log(`Hub Wide no ar em :${porta}`);
  iniciarAgendador();
  iniciarVigia();
  void limparPresas().catch(() => undefined);
  atualizarYtdlp();
  setInterval(atualizarYtdlp, 24 * 3600_000);
}
main();
