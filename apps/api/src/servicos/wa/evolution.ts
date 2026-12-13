import { ErroCanal } from './canais';

/**
 * Evolution API embutido (container wc-evolution na VPS): cria uma instância por número,
 * mostra o QR code e manda as mensagens para o webhook da Hub Wide.
 */
export const evolutionDisponivel = () => !!process.env.EVOLUTION_URL && !!process.env.EVOLUTION_KEY;
const base = () => (process.env.EVOLUTION_URL ?? '').replace(/\/$/, '');

async function evo<T>(caminho: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  if (!evolutionDisponivel()) throw new ErroCanal('A conexão por QR code não está instalada neste servidor.');
  let res: Response;
  try {
    res = await fetch(base() + caminho, {
      method: init.method ?? (init.body ? 'POST' : 'GET'),
      headers: { apikey: process.env.EVOLUTION_KEY!, 'content-type': 'application/json' },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    throw new ErroCanal(`O serviço de QR code não respondeu: ${(e as Error).message}`);
  }
  const t = await res.text();
  let d: any = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    d = t ? JSON.parse(t) : {};
  } catch {
    /* sem JSON */
  }
  if (!res.ok) throw new ErroCanal(`Serviço de QR code recusou (${res.status}): ${JSON.stringify(d?.response?.message ?? d?.message ?? t).slice(0, 200)}`);
  return d as T;
}

const EVENTOS = ['MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'MESSAGES_DELETE', 'CONNECTION_UPDATE'];
const atualizadas = new Set<string>();

/** Instâncias antigas: passa a ouvir status/reações/apagadas e a guardar o histórico (uma vez por execução). */
export async function atualizarInstancia(numeroId: string, webhookUrl: string) {
  const inst = nomeInstancia(numeroId);
  if (atualizadas.has(inst)) return;
  await evo(`/webhook/set/${inst}`, { body: { webhook: { enabled: true, url: webhookUrl, byEvents: false, base64: false, events: EVENTOS } } });
  const atual = (await evo(`/settings/find/${inst}`, {}).catch(() => null)) as { groupsIgnore?: boolean } | null;
  await evo(`/settings/set/${inst}`, { body: { rejectCall: false, msgCall: '', groupsIgnore: atual?.groupsIgnore ?? true, alwaysOnline: false, readMessages: false, readStatus: false, syncFullHistory: true } }).catch(() => undefined);
  atualizadas.add(inst);
}

export const nomeInstancia = (numeroId: string) => 'hub-' + numeroId.replace(/-/g, '').slice(0, 20);

export function configInterna(numeroId: string) {
  return { url: base(), instancia: nomeInstancia(numeroId), chave: process.env.EVOLUTION_KEY ?? '', embutido: '1' };
}

/** Cria a instância já apontando o webhook para o próprio número. */
export async function criarInstancia(numeroId: string, webhookUrl: string) {
  await evo('/instance/create', {
    body: {
      instanceName: nomeInstancia(numeroId),
      integration: 'WHATSAPP-BAILEYS',
      qrcode: true,
      groupsIgnore: true,
      alwaysOnline: false,
      readMessages: false,
      // O servidor guarda o histórico que o WhatsApp manda ao conectar: dá para importar depois.
      syncFullHistory: true,
      webhook: { url: webhookUrl, byEvents: false, base64: false, events: EVENTOS },
    },
  });
}

export interface EstadoQr {
  estado: 'open' | 'close' | 'connecting' | string;
  qr: string | null;
  telefone: string | null;
  nomePerfil: string | null;
}

export async function estado(numeroId: string): Promise<EstadoQr> {
  const inst = nomeInstancia(numeroId);
  const st = await evo<{ instance?: { state?: string } }>(`/instance/connectionState/${inst}`);
  const s = st.instance?.state ?? 'close';
  if (s === 'open') {
    const lista = await evo<{ ownerJid?: string; profileName?: string; name?: string }[] | { instance?: { owner?: string; profileName?: string } }[]>(`/instance/fetchInstances?instanceName=${inst}`);
    const x = (Array.isArray(lista) ? lista[0] : undefined) as Record<string, any> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
    const jid: string = x?.ownerJid ?? x?.instance?.owner ?? '';
    return { estado: 'open', qr: null, telefone: jid ? jid.split('@')[0].replace(/\D/g, '') : null, nomePerfil: x?.profileName ?? x?.instance?.profileName ?? null };
  }
  const c = await evo<{ base64?: string; code?: string }>(`/instance/connect/${inst}`);
  return { estado: s, qr: c.base64 ?? null, telefone: null, nomePerfil: null };
}

export async function desconectar(numeroId: string) {
  await evo(`/instance/logout/${nomeInstancia(numeroId)}`, { method: 'DELETE' }).catch(() => undefined);
}

export async function apagarInstancia(numeroId: string) {
  await evo(`/instance/delete/${nomeInstancia(numeroId)}`, { method: 'DELETE' }).catch(() => undefined);
}

/** Confere quais telefones têm WhatsApp, usando uma instância conectada. */
export async function temWhatsapp(instancia: string, telefones: string[]): Promise<Map<string, boolean>> {
  const r = await evo<{ exists?: boolean; number?: string; jid?: string }[]>(`/chat/whatsappNumbers/${instancia}`, { body: { numbers: telefones } });
  const m = new Map<string, boolean>();
  for (const x of Array.isArray(r) ? r : []) {
    const n = String(x.number ?? x.jid ?? '').replace(/\D/g, '');
    if (n) m.set(n, !!x.exists);
  }
  return m;
}
