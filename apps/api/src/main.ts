import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { AppModule } from './app.module';
import { iniciarAgendador } from './servicos/agendador';
import { limparPresas } from './servicos/transcricao';
import { paginaApresentacao } from './servicos/propostas';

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
    // Apresentação da proposta: HTML próprio, servido direto (fora do app React).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    http.get('/portal/p/:token', async (req: any, res: any) => {
      try {
        const html = await paginaApresentacao(String(req.params.token));
        if (!html) return res.status(404).type('html').send('<p style="font-family:sans-serif;padding:40px">Apresentação não encontrada.</p>');
        res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('html').send(html);
      } catch {
        res.status(500).type('html').send('<p style="font-family:sans-serif;padding:40px">Não foi possível abrir agora. Tente de novo em instantes.</p>');
      }
    });
    http.get(/^(?!\/v1\/).*/, (_req: unknown, res: { sendFile: (p: string) => void }) => res.sendFile(join(web, 'index.html')));
  } else {
    app.enableCors();
  }
  const porta = Number(process.env.PORT ?? 3000);
  await app.listen(porta);
  console.log(`Hub Wide no ar em :${porta}`);
  iniciarAgendador();
  void limparPresas().catch(() => undefined);
}
main();
