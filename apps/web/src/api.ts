/** Conversa com a API. Painel (Wil) e portal (cliente) guardam tokens separados. */
function ler(k: string) {
  try { return localStorage.getItem(k); } catch { return null; }
}
function gravar(k: string, v: string | null) {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sem armazenamento */ }
}

export const token = { get: () => ler('hub.token'), set: (v: string | null) => gravar('hub.token', v) };
export const tokenPortal = { get: () => ler('hub.portal'), set: (v: string | null) => gravar('hub.portal', v) };

export class ErroApi extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); }
}

async function chamar<T>(caminho: string, opcoes: { method?: string; body?: unknown }, t: string | null, aoSair: () => void): Promise<T> {
  // FormData (arquivos) vai como está: o navegador monta o multipart.
  const form = typeof FormData !== 'undefined' && opcoes.body instanceof FormData;
  const res = await fetch('/v1' + caminho, {
    method: opcoes.method ?? (opcoes.body !== undefined ? 'POST' : 'GET'),
    headers: { ...(opcoes.body !== undefined && !form ? { 'content-type': 'application/json' } : {}), ...(t ? { authorization: `Bearer ${t}` } : {}) },
    body: form ? (opcoes.body as FormData) : opcoes.body !== undefined ? JSON.stringify(opcoes.body) : undefined,
  });
  if (res.status === 401 && t) aoSair();
  const texto = await res.text();
  let dados: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { dados = texto ? JSON.parse(texto) : null; } catch { dados = { message: texto }; }
  if (!res.ok) {
    const m = Array.isArray(dados?.message) ? dados.message[0] : dados?.message;
    throw new ErroApi(res.status, m || 'Não deu certo. Tente de novo.');
  }
  return dados as T;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function api<T = any>(caminho: string, opcoes: { method?: string; body?: unknown } = {}): Promise<T> {
  return chamar<T>(caminho, opcoes, token.get(), () => {
    token.set(null);
    window.location.assign('/entrar');
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function apiPortal<T = any>(caminho: string, opcoes: { method?: string; body?: unknown } = {}): Promise<T> {
  return chamar<T>(caminho, opcoes, tokenPortal.get(), () => {
    tokenPortal.set(null);
    window.location.assign('/portal');
  });
}

/** Lê um arquivo do computador como base64 (para enviar à API). */
export function lerArquivo(f: File): Promise<{ nome: string; base64: string; tipo: string }> {
  return new Promise((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok({ nome: f.name, base64: String(r.result), tipo: f.type });
    r.onerror = () => erro(r.error);
    r.readAsDataURL(f);
  });
}
