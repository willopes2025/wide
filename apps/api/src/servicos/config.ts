import { q, q1 } from '../db/conexao';
import { abrir, selar } from './segredo';

/**
 * Configurações do Hub, uma chave por integração. Campos marcados como segredo
 * ficam selados (AES-GCM) e nunca voltam para a tela, só "••••" + final.
 */
export const SEGREDOS: Record<string, string[]> = {
  asaas: ['chave'],
  smtp: ['senha'],
  whatsapp: ['token'],
  anthropic: ['chave'],
  postagens: ['token'],
  github: ['token'],
  meta_ads: ['token'],
  transcricao: ['chave', 'proxy'],
};

export interface ConfigAsaas { chave?: string; ambiente?: 'producao' | 'sandbox'; webhookToken?: string; servicoMunicipalId?: string; servicoMunicipalCodigo?: string; servicoDescricao?: string; issAliquota?: number; nfseAutomatica?: boolean }
export interface ConfigSmtp { host?: string; porta?: number; usuario?: string; senha?: string; remetente?: string; avisarEmail?: string }
export interface ConfigWhatsapp { provedor?: 'zapi' | 'evolution'; url?: string; instancia?: string; token?: string; clientToken?: string; avisarNumero?: string }
export interface ConfigPostagens { url?: string; token?: string }
export interface ConfigGithub { token?: string }
export interface ConfigTranscricao { provedor?: 'openai' | 'elevenlabs'; chave?: string; modelo?: string; separarFalantes?: boolean; proxy?: string }
export interface ConfigAnthropic { chave?: string; modelo?: string }
export interface ConfigEmpresa { nome?: string; cnpj?: string; endereco?: string; representante?: string; cpfRepresentante?: string; email?: string; telefone?: string; cidadeForo?: string; slaHoras?: Record<string, number> }

export async function lerConfig<T = Record<string, unknown>>(chave: string): Promise<T> {
  const r = await q1<{ valor: Record<string, unknown> }>('select valor from config where chave=$1', [chave]);
  const v = { ...(r?.valor ?? {}) };
  for (const s of SEGREDOS[chave] ?? []) if (typeof v[s] === 'string') v[s] = abrir(v[s] as string);
  // Servidor de Postagens: na VPS vem pronto do .env (mesmo servidor).
  if (chave === 'postagens') {
    if (!v.url && process.env.POSTAGENS_URL) v.url = process.env.POSTAGENS_URL;
    if (!v.token && process.env.POSTAGENS_TOKEN) v.token = process.env.POSTAGENS_TOKEN;
  }
  return v as T;
}

/** Para a tela: segredos mascarados. */
export async function lerConfigPublica(chave: string) {
  const r = await q1<{ valor: Record<string, unknown> }>('select valor from config where chave=$1', [chave]);
  const v = { ...(r?.valor ?? {}) };
  for (const s of SEGREDOS[chave] ?? []) {
    if (typeof v[s] === 'string') {
      const a = abrir(v[s] as string) ?? '';
      v[s] = a ? '••••' + a.slice(-4) : '';
    }
  }
  return v;
}

/** Grava mesclando; segredo vazio ou mascarado mantém o anterior. */
export async function gravarConfig(chave: string, novo: Record<string, unknown>) {
  const r = await q1<{ valor: Record<string, unknown> }>('select valor from config where chave=$1', [chave]);
  const atual = { ...(r?.valor ?? {}) };
  for (const [k, v] of Object.entries(novo)) {
    if ((SEGREDOS[chave] ?? []).includes(k)) {
      if (typeof v !== 'string' || !v || v.startsWith('••••')) continue;
      atual[k] = selar(v);
    } else atual[k] = v;
  }
  await q('insert into config (chave, valor) values ($1,$2) on conflict (chave) do update set valor=$2, atualizado_em=now()', [chave, atual]);
}

export const urlPublica = () => (process.env.PUBLIC_URL || 'http://localhost:5191').replace(/\/$/, '');
export const urlPortal = () => (process.env.PORTAL_URL || urlPublica()).replace(/\/$/, '');
