import { BadRequestException } from '@nestjs/common';
import { createHmac, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';

export const PASTA = process.env.ARQUIVOS_DIR || join(process.cwd(), 'dados', 'arquivos');

/** Guarda um arquivo vindo em base64 (até 25 MB). Devolve o caminho relativo. */
export function guardar(nome: string, base64: string): { caminho: string; tamanho: number } {
  const buf = Buffer.from(base64.replace(/^data:[^;]+;base64,/, ''), 'base64');
  if (buf.length > 25 * 1024 * 1024) throw new BadRequestException('Arquivo maior que 25 MB. Mande pelo Google Drive e cole o link.');
  const mes = new Date().toISOString().slice(0, 7);
  mkdirSync(join(PASTA, mes), { recursive: true });
  const ext = extname(nome).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 8);
  const caminho = `${mes}/${randomBytes(12).toString('hex')}${ext}`;
  writeFileSync(join(PASTA, caminho), buf);
  return { caminho, tamanho: buf.length };
}

const segredo = () => process.env.JWT_SECRET || 'dev-somente';
/** Link assinado, válido por 7 dias. */
export function linkArquivo(id: string) {
  const exp = Date.now() + 7 * 86_400_000;
  const sig = createHmac('sha256', segredo()).update(`${id}.${exp}`).digest('hex').slice(0, 32);
  return `/v1/arquivo/${id}?e=${exp}&s=${sig}`;
}
export function conferirLink(id: string, exp: string, sig: string) {
  if (Number(exp) < Date.now()) return false;
  return createHmac('sha256', segredo()).update(`${id}.${exp}`).digest('hex').slice(0, 32) === sig;
}
