import nodemailer from 'nodemailer';
import { q } from '../db/conexao';
import { ConfigSmtp, ConfigWhatsapp, lerConfig } from './config';

/** E-mail pela conta SMTP da Wide (Configurações › E-mail). */
export async function enviarEmail(para: string, assunto: string, html: string): Promise<{ ok: boolean; erro?: string }> {
  const c = await lerConfig<ConfigSmtp>('smtp');
  if (!c.host || !c.usuario || !c.senha) return log('email', para, assunto, false, 'E-mail (SMTP) não configurado');
  try {
    const t = nodemailer.createTransport({ host: c.host, port: c.porta ?? 465, secure: (c.porta ?? 465) === 465, auth: { user: c.usuario, pass: c.senha } });
    await t.sendMail({ from: c.remetente || `Wide Inteligência Comercial <${c.usuario}>`, to: para, subject: assunto, html: moldura(assunto, html) });
    return log('email', para, assunto, true);
  } catch (e) {
    return log('email', para, assunto, false, (e as Error).message);
  }
}

/** WhatsApp por Z-API ou Evolution (Configurações › WhatsApp). */
export async function enviarWhatsapp(numero: string, texto: string): Promise<{ ok: boolean; erro?: string }> {
  const c = await lerConfig<ConfigWhatsapp>('whatsapp');
  const tel = (numero ?? '').replace(/\D/g, '');
  if (!tel) return { ok: false, erro: 'sem número' };
  const destino = tel.length <= 11 ? '55' + tel : tel;
  // Número da Wide conectado no próprio Hub (CRM): manda por ele e a mensagem fica na conversa.
  try {
    const { enviarPeloHub } = await import('./wa/whatsapp');
    if (await enviarPeloHub(destino, texto)) return log('whatsapp', destino, texto.slice(0, 60), true);
  } catch (e) {
    if (!c.url || !c.token) return log('whatsapp', destino, texto.slice(0, 60), false, (e as Error).message);
  }
  if (!c.url || !c.token) return log('whatsapp', destino, texto.slice(0, 60), false, 'WhatsApp não configurado');
  try {
    let r: Response;
    if (c.provedor === 'evolution') {
      r = await fetch(`${c.url.replace(/\/$/, '')}/message/sendText/${c.instancia}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', apikey: c.token },
        body: JSON.stringify({ number: destino, text: texto }),
        signal: AbortSignal.timeout(15_000),
      });
    } else {
      r = await fetch(`${c.url.replace(/\/$/, '')}/instances/${c.instancia}/token/${c.token}/send-text`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(c.clientToken ? { 'client-token': c.clientToken } : {}) },
        body: JSON.stringify({ phone: destino, message: texto }),
        signal: AbortSignal.timeout(15_000),
      });
    }
    if (!r.ok) return log('whatsapp', destino, texto.slice(0, 60), false, `HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return log('whatsapp', destino, texto.slice(0, 60), true);
  } catch (e) {
    return log('whatsapp', destino, texto.slice(0, 60), false, (e as Error).message);
  }
}

/** Aviso para o próprio Wil (número e e-mail de aviso da configuração). */
export async function avisarWide(titulo: string, texto: string) {
  const w = await lerConfig<ConfigWhatsapp>('whatsapp');
  const s = await lerConfig<ConfigSmtp>('smtp');
  if (w.avisarNumero) await enviarWhatsapp(w.avisarNumero, `*${titulo}*\n${texto}`);
  if (s.avisarEmail) await enviarEmail(s.avisarEmail, titulo, `<p>${esc(texto).replace(/\n/g, '<br>')}</p>`);
}

async function log(canal: string, destino: string, assunto: string, ok: boolean, erro?: string) {
  await q('insert into envios_log (canal, destino, assunto, ok, erro) values ($1,$2,$3,$4,$5)', [canal, destino, assunto, ok, erro ?? null]).catch(() => {});
  return { ok, erro };
}

export const esc = (s: string) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function moldura(titulo: string, corpo: string) {
  return `<div style="font-family:Inter,Arial,sans-serif;background:#f6f6f4;padding:24px"><div style="max-width:560px;margin:auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e6e5e1">
<div style="background:#070707;padding:18px 24px;color:#fff;font-weight:700">Wide <span style="color:#D0121B">|</span> Inteligência Comercial</div>
<div style="padding:24px;color:#1b1b21;font-size:15px;line-height:1.55"><h2 style="margin:0 0 12px;font-size:19px">${esc(titulo)}</h2>${corpo}</div></div></div>`;
}

export function botaoEmail(url: string, texto: string) {
  return `<p style="margin:22px 0"><a href="${url}" style="background:#D0121B;color:#fff;padding:12px 22px;border-radius:99px;text-decoration:none;font-weight:600">${esc(texto)}</a></p>`;
}
