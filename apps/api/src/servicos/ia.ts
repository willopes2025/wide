import { ConfigAnthropic, ConfigTranscricao, lerConfig } from './config';

/** Chave da OpenAI disponível no Hub (a mesma da transcrição), se houver. */
async function chaveOpenai() {
  const t = await lerConfig<ConfigTranscricao>('transcricao');
  if (t.chave && t.provedor !== 'elevenlabs') return t.chave;
  return process.env.OPENAI_API_KEY || null;
}

/** Reserva: OpenAI (gpt-4o-mini) em modo JSON. */
async function openaiJson<T>(chave: string, sistema: string, texto: string, maxTokens: number): Promise<T | null> {
  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${chave}` },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: sistema + '\nResponda só com JSON válido.' }, { role: 'user', content: texto }],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return JSON.parse(j.choices?.[0]?.message?.content ?? 'null') as T;
  } catch {
    return null;
  }
}

/** Uma chamada simples à IA que devolve JSON: Claude se houver chave; senão OpenAI; sem nenhuma, null. */
export async function iaJson<T>(sistema: string, texto: string, maxTokens = 600): Promise<T | null> {
  const c = await lerConfig<ConfigAnthropic>('anthropic');
  if (!c.chave) {
    const k = await chaveOpenai();
    return k ? openaiJson<T>(k, sistema, texto, maxTokens) : null;
  }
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
