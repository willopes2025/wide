import { ConfigAnthropic, lerConfig } from './config';

/** Uma chamada simples ao Claude que devolve JSON. Sem chave configurada, devolve null. */
export async function iaJson<T>(sistema: string, texto: string, maxTokens = 600): Promise<T | null> {
  const c = await lerConfig<ConfigAnthropic>('anthropic');
  if (!c.chave) return null;
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': c.chave, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: c.modelo || 'claude-haiku-5-5', max_tokens: maxTokens, system: sistema + '\nResponda só com JSON válido, sem texto fora dele.', messages: [{ role: 'user', content: texto }] }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const t: string = j.content?.[0]?.text ?? '';
    const m = t.match(/\{[\s\S]*\}/);
    return m ? (JSON.parse(m[0]) as T) : null;
  } catch {
    return null;
  }
}

/** Triagem de chamado: categoria, prioridade e título curto. */
export async function triarChamado(texto: string) {
  return iaJson<{ titulo: string; categoria: string; prioridade: string; resumo: string }>(
    'Você faz a triagem de chamados de suporte da Wide Inteligência Comercial (CRM, automação de WhatsApp, sistemas, conteúdo para Instagram, tráfego pago). ' +
      'Classifique: categoria em erro|duvida|melhoria|financeiro|acesso|conteudo|outro; prioridade em baixa|media|alta|urgente (urgente = sistema parado ou venda/atendimento travado). ' +
      'Formato: {"titulo":"até 70 caracteres","categoria":"...","prioridade":"...","resumo":"1 frase"}',
    texto,
  );
}
