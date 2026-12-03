import { spawn } from 'node:child_process';

/**
 * Áudio gravado no navegador (webm/opus) vira ogg/opus, o formato de áudio de voz do WhatsApp
 * (a Meta não aceita webm). Sem ffmpeg no servidor, devolve o original.
 */
export function paraOggOpus(entrada: Buffer): Promise<Buffer | null> {
  return new Promise((ok) => {
    let p;
    try {
      p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-vn', '-c:a', 'libopus', '-b:a', '32k', '-ar', '48000', '-ac', '1', '-f', 'ogg', 'pipe:1']);
    } catch {
      return ok(null);
    }
    const partes: Buffer[] = [];
    p.stdout.on('data', (d: Buffer) => partes.push(d));
    p.on('error', () => ok(null));
    p.on('close', (code) => ok(code === 0 && partes.length ? Buffer.concat(partes) : null));
    p.stdin.on('error', () => undefined);
    p.stdin.end(entrada);
  });
}
