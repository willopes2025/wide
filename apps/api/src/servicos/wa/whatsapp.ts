import { q, q1, registrar } from '../../db/conexao';
import { urlPublica } from '../config';
import { avisarWide } from '../notificar';
import { conexaoEvolution, ErroCanal, Lido, MensagemSaida } from './canais';
import { configInterna, criarInstancia, estado as estadoEvo, evolutionDisponivel, atualizarInstancia } from './evolution';
import { salvarMidia, tipoPorMime } from './midia';

/**
 * WhatsApp da Wide dentro do Hub (um número, por QR code no Evolution embutido).
 * Cada conversa é ligada a um contato/cliente ou a um lead; telefone novo vira lead "novo" no funil.
 */
export const so = (v?: string | null) => (v ?? '').replace(/\D/g, '');
const fim8 = (t: string) => so(t).slice(-8);

export async function numero() {
  let n = await q1('select * from wa_numero limit 1');
  if (!n) n = await q1(`insert into wa_numero (nome) values ('Wide') returning *`);
  return n;
}

const webhook = (segredo: string) => `${process.env.APP_INTERNAL_URL || 'http://hub-app:3000'}/v1/wa/webhook/${segredo}`;
void urlPublica;

export async function conectar() {
  const n = await numero();
  if (!evolutionDisponivel()) throw new ErroCanal('O WhatsApp por QR code não está instalado neste servidor.');
  try {
    await criarInstancia(n.id, webhook(n.segredo));
  } catch (e) {
    if (!/already|exist|em uso|in use/i.test((e as Error).message)) throw e;
    await atualizarInstancia(n.id, webhook(n.segredo)).catch(() => undefined);
  }
  return estadoNumero();
}

export async function estadoNumero() {
  const n = await numero();
  if (!evolutionDisponivel()) return { instalado: false, estado: 'close', qr: null, telefone: null, nomePerfil: null };
  try {
    const e = await estadoEvo(n.id);
    if (e.estado === 'open' && (n.estado !== 'open' || n.telefone !== e.telefone)) {
      await q(`update wa_numero set estado='open', telefone=$2, nome_perfil=$3, conectado_em=now() where id=$1`, [n.id, e.telefone, e.nomePerfil]);
      await atualizarInstancia(n.id, webhook(n.segredo)).catch(() => undefined);
    } else if (e.estado !== 'open' && n.estado === 'open') {
      await q(`update wa_numero set estado=$2 where id=$1`, [n.id, e.estado]);
    }
    return { instalado: true, ...e, telefone: e.telefone ?? n.telefone };
  } catch (err) {
    return { instalado: true, estado: 'close', qr: null, telefone: n.telefone, nomePerfil: n.nome_perfil, erro: (err as Error).message };
  }
}

export async function conexao() {
  const n = await numero();
  return conexaoEvolution(configInterna(n.id));
}

/** Acha (ou cria) a conversa do telefone e liga ao contato/cliente ou lead. */
export async function garantirConversa(telefone: string, nome: string | null, criarLead = true) {
  const tel = so(telefone);
  let c = await q1('select * from wa_conversas where telefone=$1', [tel]);
  if (!c) {
    const f = fim8(tel);
    const contato = await q1(`select id, cliente_id, nome from contatos where right(regexp_replace(coalesce(telefone,''),'\\D','','g'),8)=$1 limit 1`, [f]);
    const cliente = contato ? null : await q1(`select id from clientes where right(regexp_replace(coalesce(telefone,''),'\\D','','g'),8)=$1 or right(regexp_replace(coalesce(whatsapp_aprovacao,''),'\\D','','g'),8)=$1 limit 1`, [f]);
    let lead = await q1(`select id from leads where right(regexp_replace(coalesce(telefone,''),'\\D','','g'),8)=$1 order by atualizado_em desc limit 1`, [f]);
    if (!contato && !cliente && !lead && criarLead) {
      lead = await q1(`insert into leads (nome, telefone, origem, etapa, observacoes) values ($1,$2,'whatsapp','novo','Chegou pelo WhatsApp da Wide') returning id`, [nome || `+${tel}`, tel]);
      await avisarWide('Lead novo no WhatsApp 🟢', `${nome ?? ''} +${tel}`).catch(() => undefined);
    }
    c = await q1(
      `insert into wa_conversas (telefone, nome, lead_id, cliente_id, contato_id) values ($1,$2,$3,$4,$5) on conflict (telefone) do update set nome=coalesce(wa_conversas.nome, excluded.nome) returning *`,
      [tel, contato?.nome ?? nome, lead?.id ?? null, contato?.cliente_id ?? cliente?.id ?? null, contato?.id ?? null],
    );
  } else if (nome && !c.nome) {
    await q('update wa_conversas set nome=$2 where id=$1', [c.id, nome]);
  }
  return c;
}

/** Webhook do Evolution: mensagens, status, reações e apagadas. */
export async function receber(lido: Lido) {
  for (const m of lido.mensagens) {
    if (!m.telefone) continue;
    const conv = await garantirConversa(m.telefone, m.minha ? null : m.nome, !m.minha);
    let caminho: string | null = null;
    let mime: string | null = m.midia?.mime ?? null;
    if (m.midia) {
      try {
        const cx = await conexao();
        const b = await cx.baixarMidia(m.midia.ref);
        mime = b.mime;
        caminho = salvarMidia(b.conteudo, b.mime, m.midia.nome);
      } catch { /* mídia indisponível: fica só o tipo */ }
    }
    const ins = await q1(
      `insert into wa_mensagens (conversa_id, id_externo, minha, tipo, texto, midia_ref, midia_caminho, midia_mime, midia_nome, status, cita_id_externo, quando, autor)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict (id_externo) do nothing returning id`,
      [conv.id, m.idExterno, m.minha, m.tipo, m.texto, m.midia?.ref ?? null, caminho, mime, m.midia?.nome ?? null, m.minha ? 'enviada' : 'recebida', m.citaIdExterno ?? null, m.quando, m.minha ? 'celular' : null],
    );
    if (!ins) continue;
    const previa = m.texto ?? `[${m.tipo}]`;
    await q(
      `update wa_conversas set ultima_em=greatest(coalesce(ultima_em,$2),$2), ultima_previa=$3, arquivada=false,
         nao_lidas=nao_lidas + case when $4 then 0 else 1 end, ultima_entrada_em=case when $4 then ultima_entrada_em else $2 end where id=$1`,
      [conv.id, m.quando, previa.slice(0, 140), m.minha],
    );
    if (!m.minha && conv.lead_id) await q('update leads set atualizado_em=now() where id=$1', [conv.lead_id]);
  }
  for (const s of lido.status) await q('update wa_mensagens set status=$2, erro=$3 where id_externo=$1', [s.idExterno, s.status, s.erro ?? null]);
  for (const r of lido.reacoes) await q(`update wa_mensagens set reacoes = (select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(reacoes) x where (x->>'minha')::boolean <> $3) || case when $2='' then '[]'::jsonb else jsonb_build_array(jsonb_build_object('emoji',$2::text,'minha',$3::boolean)) end where id_externo=$1`, [r.idExterno, r.emoji, r.minha]);
  for (const a of lido.apagadas) await q('update wa_mensagens set apagada=true where id_externo=$1', [a]);
}

/** Envia pelo número da Wide e grava na conversa. */
export async function enviar(conversaId: string, m: Omit<MensagemSaida, 'para'>, autor: string) {
  const conv = await q1('select * from wa_conversas where id=$1', [conversaId]);
  if (!conv) throw new ErroCanal('Conversa não encontrada.');
  const cx = await conexao();
  let caminho: string | null = null;
  if (m.midia) caminho = salvarMidia(m.midia.conteudo, m.midia.mime, m.midia.nome);
  const r = await cx.enviar({ ...m, para: conv.telefone });
  await q(
    `insert into wa_mensagens (conversa_id, id_externo, minha, tipo, texto, midia_caminho, midia_mime, midia_nome, status, cita_id_externo, autor) values ($1,$2,true,$3,$4,$5,$6,$7,'enviada',$8,$9) on conflict (id_externo) do nothing`,
    [conversaId, r.idExterno, m.tipo, m.texto ?? null, caminho, m.midia?.mime ?? null, m.midia?.nome ?? null, m.citar?.idExterno ?? null, autor],
  );
  await q('update wa_conversas set ultima_em=now(), ultima_previa=$2, nao_lidas=0 where id=$1', [conversaId, (m.texto ?? `[${m.tipo}]`).slice(0, 140)]);
  if (conv.cliente_id) await registrar(conv.cliente_id, 'whatsapp', `WhatsApp enviado: ${(m.texto ?? m.tipo).slice(0, 80)}`);
  return r;
}

/** Usado pelos avisos do Hub (códigos, links, faturas) quando o número da Wide está conectado. */
export async function enviarPeloHub(telefone: string, texto: string) {
  const n = await q1(`select estado from wa_numero limit 1`);
  if (!n || n.estado !== 'open' || !evolutionDisponivel()) return null;
  const conv = await garantirConversa(telefone, null, false);
  await enviar(conv.id, { tipo: 'texto', texto }, 'Hub (automático)');
  return true;
}

export { tipoPorMime };
