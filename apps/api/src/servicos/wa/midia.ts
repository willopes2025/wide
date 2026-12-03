import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

/**
 * Arquivos das conversas (fotos, áudios, vídeos, documentos), guardados em disco no servidor.
 * O navegador abre por um link assinado que vale algumas horas (imagem e áudio não mandam o token de login).
 */
export const LIMITE_MIDIA = 25 * 1024 * 1024;

export const pastaMidia = () => process.env.MIDIA_DIR || join(process.cwd(), 'dados', 'midia');
const segredo = () => process.env.SEGREDO_CHAVE || process.env.JWT_SECRET || 'wide-hub';

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/webm': 'webm', 'audio/aac': 'aac', 'audio/amr': 'amr',
  'video/mp4': 'mp4', 'video/3gpp': '3gp', 'video/quicktime': 'mov', 'video/webm': 'webm',
  'application/pdf': 'pdf',
};

/** Tipo da mensagem pelo mime do arquivo. */
export function tipoPorMime(mime: string): 'imagem' | 'audio' | 'video' | 'documento' {
  if (mime.startsWith('image/')) return 'imagem';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  return 'documento';
}

export function salvarMidia(conteudo: Buffer, mime: string, nome?: string | null): string {
  if (conteudo.length > LIMITE_MIDIA) throw new Error('arquivo maior que 25 MB');
  const base = (mime || 'application/octet-stream').split(';')[0].trim();
  const ext = EXT[base] ?? (nome?.includes('.') ? nome.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) : 'bin');
  const agora = new Date();
  const rel = `${agora.getUTCFullYear()}/${String(agora.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}.${ext || 'bin'}`;
  const abs = join(pastaMidia(), rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, conteudo);
  return rel;
}

/** Caminho absoluto, sem deixar sair da pasta de mídia. */
export function caminhoMidia(rel: string): string | null {
  const limpo = normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
  if (limpo.startsWith('/') || limpo.includes('..')) return null;
  return join(pastaMidia(), limpo);
}

const assinatura = (rel: string, exp: number) => createHmac('sha256', segredo()).update(`${rel}|${exp}`).digest('hex').slice(0, 32);

/** Link para o navegador abrir o arquivo (vale 6 horas). */
export function linkMidia(rel: string | null | undefined): string | null {
  if (!rel) return null;
  const exp = Math.floor(Date.now() / 1000) + 6 * 3600;
  return `/v1/wa/midia/${rel}?e=${exp}&a=${assinatura(rel, exp)}`;
}

export function linkValido(rel: string, exp: string, a: string) {
  const e = Number(exp);
  if (!e || e < Date.now() / 1000) return false;
  const certo = Buffer.from(assinatura(rel, e));
  const dado = Buffer.from(String(a));
  return certo.length === dado.length && timingSafeEqual(certo, dado);
}
