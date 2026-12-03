import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Chaves de terceiros (Asaas) ficam seladas no banco com AES-256-GCM.
 * A chave de selagem vem de SEGREDO_CHAVE (ou do JWT_SECRET, se faltar).
 */
function chave() {
  const base = process.env.SEGREDO_CHAVE || process.env.JWT_SECRET || 'dev-somente';
  return createHash('sha256').update('wide-hub:' + base).digest();
}

export function selar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chave(), iv);
  const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), dados.toString('base64')].join('.');
}

export function abrir(selado: string | null | undefined): string | null {
  if (!selado) return null;
  const [v, iv, tag, dados] = selado.split('.');
  if (v !== 'v1') return null;
  const d = createDecipheriv('aes-256-gcm', chave(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(dados, 'base64')), d.final()]).toString('utf8');
}
