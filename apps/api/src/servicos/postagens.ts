import { BadRequestException } from '@nestjs/common';
import { ConfigPostagens, lerConfig } from './config';

/**
 * Cliente do MCP "Postagens e Anúncios" (servidor próprio da Wide).
 * Fala JSON-RPC por HTTP (Streamable HTTP) e chama a ferramenta "publicar".
 */
async function rpc(url: string, token: string | undefined, sessao: string | null, corpo: unknown) {
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(sessao ? { 'mcp-session-id': sessao } : {}),
    },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(60_000),
  });
  const txt = await r.text();
  if (!r.ok) throw new BadRequestException(`Postagens: HTTP ${r.status} ${txt.slice(0, 200)}`);
  // Resposta pode vir como SSE ("data: {...}")
  const linha = txt.includes('data:') ? txt.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).pop() : txt;
  return { json: linha ? JSON.parse(linha) : {}, sessao: r.headers.get('mcp-session-id') ?? sessao };
}

export async function chamarPostagens(ferramenta: string, args: Record<string, unknown>) {
  const c = await lerConfig<ConfigPostagens>('postagens');
  if (!c.url) throw new BadRequestException('Configure o endereço do servidor de Postagens em Configurações › Postagens.');
  const ini = await rpc(c.url, c.token, null, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'wide-hub', version: '1.0' } } });
  await rpc(c.url, c.token, ini.sessao, { jsonrpc: '2.0', method: 'notifications/initialized' }).catch(() => null);
  const r = await rpc(c.url, c.token, ini.sessao, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: ferramenta, arguments: args } });
  if (r.json.error) throw new BadRequestException(`Postagens: ${r.json.error.message}`);
  const texto = (r.json.result?.content ?? []).map((x: { text?: string }) => x.text ?? '').join('\n');
  if (r.json.result?.isError) throw new BadRequestException(`Postagens: ${texto.slice(0, 300)}`);
  return texto;
}

const TIPO: Record<string, string> = { feed: 'imagem', carrossel: 'carrossel', reels: 'reel', video: 'video', story: 'story', texto: 'texto' };

export async function agendarPost(p: { empresa: string; formato: string; legenda: string; midias: string[]; plataformas: string[]; quando: string | null }) {
  return chamarPostagens('publicar', {
    empresa: p.empresa,
    tipo: TIPO[p.formato] ?? 'imagem',
    legenda: p.legenda,
    midias: p.midias,
    plataformas: p.plataformas,
    agendar_para: p.quando,
  });
}
