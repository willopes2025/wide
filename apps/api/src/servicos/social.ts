import { BadRequestException } from '@nestjs/common';
import { createDecipheriv, createHmac, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { q, q1 } from '../db/conexao';
import { lerConfig } from './config';

/**
 * Lê o servidor de Postagens (wide-social) direto do banco dele (SQLite, só leitura):
 * empresas, contas conectadas e posts agendados/publicados. Os tokens das Páginas ficam
 * cifrados com Fernet (ENCRYPTION_KEY do wide-social) e são usados só aqui, para ler
 * as métricas na API da Meta.
 */
/** Corta sem quebrar emoji (par substituto solto vira JSON inválido no Postgres). */
const corta = (t: unknown, n: number) => Array.from(String(t ?? '')).slice(0, n).join('');

const GRAPH = () => `https://graph.facebook.com/${process.env.GRAPH_VERSION || 'v25.0'}`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Linha = Record<string, any>;

function banco() {
  const arq = process.env.SOCIAL_DB;
  if (!arq || !existsSync(arq)) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require('node:sqlite');
  return new DatabaseSync(arq, { readOnly: true });
}

export function socialDisponivel() {
  return !!process.env.SOCIAL_DB && existsSync(process.env.SOCIAL_DB);
}

export function lerSocial<T = Linha>(sql: string, ...params: unknown[]): T[] {
  const d = banco();
  if (!d) return [];
  try {
    return d.prepare(sql).all(...params) as T[];
  } finally {
    d.close();
  }
}

/** Fernet (cryptography.fernet) em Node. */
export function fernetAbrir(token: string, chave = process.env.SOCIAL_KEY || '') {
  const k = Buffer.from(chave.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  if (k.length !== 32) throw new Error('SOCIAL_KEY inválida');
  const t = Buffer.from(token.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const corpo = t.subarray(0, t.length - 32);
  const mac = createHmac('sha256', k.subarray(0, 16)).update(corpo).digest();
  if (!timingSafeEqual(mac, t.subarray(t.length - 32))) throw new Error('token cifrado inválido');
  const iv = t.subarray(9, 25);
  const d = createDecipheriv('aes-128-cbc', k.subarray(16), iv);
  return Buffer.concat([d.update(t.subarray(25, t.length - 32)), d.final()]).toString('utf8');
}

async function graph<T = Linha>(caminho: string, token: string, params: Record<string, string> = {}): Promise<T> {
  const u = new URL(GRAPH() + caminho);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set('access_token', token);
  const r = await fetch(u, { signal: AbortSignal.timeout(20_000) });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error?.message ?? `Meta HTTP ${r.status}`);
  return j as T;
}

/** Tenta várias métricas; as que a Meta recusar ficam de fora. */
async function insightsTolerante(caminho: string, token: string, metricas: string[], extra: Record<string, string>) {
  const out: Record<string, number> = {};
  for (const m of metricas) {
    try {
      const j = await graph<{ data: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }>(caminho, token, { metric: m, ...extra });
      for (const d of j.data ?? []) {
        const v = d.total_value?.value ?? (d.values ?? []).reduce((a, x) => a + (typeof x.value === 'number' ? x.value : 0), 0);
        out[d.name] = v;
      }
    } catch { /* métrica indisponível para esta conta */ }
  }
  return out;
}

export interface ContaSocial { id: number; empresa_id: number; slug: string; empresa: string; plataforma: 'instagram' | 'facebook'; externo_id: string; page_id: string; nome: string | null; ativa: number; atualizado_em: string; token_cifrado: string }

export function contasSocial(slug?: string): ContaSocial[] {
  return lerSocial<ContaSocial>(
    `select c.*, e.slug, e.nome as empresa from contas c join empresas e on e.id=c.empresa_id ${slug ? 'where e.slug=?' : ''} order by e.nome, c.plataforma`,
    ...(slug ? [slug] : []),
  );
}

const diaSeg = (dias: number) => String(Math.floor(Date.now() / 1000) - dias * 86400);

async function metricasInstagram(c: ContaSocial, token: string) {
  const perfil = await graph<Linha>(`/${c.externo_id}`, token, { fields: 'username,name,followers_count,follows_count,media_count,profile_picture_url' });
  const conta = await insightsTolerante(`/${c.externo_id}/insights`, token, ['reach', 'profile_views', 'accounts_engaged', 'total_interactions', 'views'], { period: 'day', metric_type: 'total_value', since: diaSeg(28), until: diaSeg(0) });
  const midias = await graph<{ data: Linha[] }>(`/${c.externo_id}/media`, token, { fields: 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,thumbnail_url,media_url', limit: '20' });
  const posts = [];
  for (const m of midias.data ?? []) {
    const ins = await insightsTolerante(`/${m.id}/insights`, token, ['reach', 'saved', 'shares', 'views', 'total_interactions'], {});
    posts.push({
      id: m.id, legenda: corta(m.caption, 160), tipo: m.media_product_type === 'REELS' ? 'reels' : m.media_type === 'CAROUSEL_ALBUM' ? 'carrossel' : m.media_type === 'VIDEO' ? 'video' : 'feed',
      link: m.permalink, em: m.timestamp, imagem: m.thumbnail_url ?? (m.media_type === 'VIDEO' ? null : m.media_url),
      curtidas: m.like_count ?? 0, comentarios: m.comments_count ?? 0, alcance: ins.reach ?? null, salvos: ins.saved ?? null, compartilhamentos: ins.shares ?? null, visualizacoes: ins.views ?? null,
      interacoes: ins.total_interactions ?? (m.like_count ?? 0) + (m.comments_count ?? 0),
    });
  }
  const comAlcance = posts.filter((p) => p.alcance);
  const engaj = comAlcance.length ? comAlcance.reduce((a, p) => a + p.interacoes / p.alcance!, 0) / comAlcance.length : perfil.followers_count ? posts.reduce((a, p) => a + p.interacoes, 0) / Math.max(posts.length, 1) / perfil.followers_count : null;
  return {
    nome: perfil.username ? `@${perfil.username}` : c.nome,
    seguidores: perfil.followers_count ?? null, publicacoes: perfil.media_count ?? null,
    alcance_28: conta.reach ?? null, visitas_perfil_28: conta.profile_views ?? null, interacoes_28: conta.total_interactions ?? null, engajamento_medio: engaj,
    dados: { foto: perfil.profile_picture_url, seguindo: perfil.follows_count, contas_engajadas_28: conta.accounts_engaged, visualizacoes_28: conta.views, posts },
  };
}

async function metricasFacebook(c: ContaSocial, token: string) {
  const p = await graph<Linha>(`/${c.page_id}`, token, { fields: 'name,followers_count,fan_count,link' });
  const ins = await insightsTolerante(`/${c.page_id}/insights`, token, ['page_impressions_unique', 'page_post_engagements', 'page_views_total', 'page_follows'], { period: 'day', since: diaSeg(28), until: diaSeg(0) });
  const feed = await graph<{ data: Linha[] }>(`/${c.page_id}/posts`, token, { fields: 'id,message,created_time,permalink_url,full_picture', limit: '10' }).catch(() => ({ data: [] }));
  return {
    nome: p.name ?? c.nome, seguidores: p.followers_count ?? p.fan_count ?? null, publicacoes: null,
    alcance_28: ins.page_impressions_unique ?? null, visitas_perfil_28: ins.page_views_total ?? null, interacoes_28: ins.page_post_engagements ?? null, engajamento_medio: null,
    dados: { link: p.link, curtidas_pagina: p.fan_count, posts: (feed.data ?? []).map((x) => ({ id: x.id, legenda: corta(x.message, 160), em: x.created_time, link: x.permalink_url, imagem: x.full_picture })) },
  };
}

const hojeSP = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

async function gravar(clienteId: string | null, slug: string, plataforma: string, externa: string, m: Linha | null, erro?: string) {
  await q(
    `insert into social_metricas (cliente_id, empresa_slug, plataforma, conta_externa, nome, data, seguidores, publicacoes, alcance_28, visitas_perfil_28, interacoes_28, engajamento_medio, dados, erro)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     on conflict (plataforma, conta_externa, data) do update set cliente_id=excluded.cliente_id, nome=coalesce(excluded.nome, social_metricas.nome), seguidores=coalesce(excluded.seguidores, social_metricas.seguidores),
       publicacoes=excluded.publicacoes, alcance_28=excluded.alcance_28, visitas_perfil_28=excluded.visitas_perfil_28, interacoes_28=excluded.interacoes_28, engajamento_medio=excluded.engajamento_medio,
       dados=case when excluded.erro is null then excluded.dados else social_metricas.dados end, erro=excluded.erro, atualizado_em=now()`,
    [clienteId, slug, plataforma, externa, m?.nome ?? null, hojeSP(), m?.seguidores ?? null, m?.publicacoes ?? null, m?.alcance_28 ?? null, m?.visitas_perfil_28 ?? null, m?.interacoes_28 ?? null, m?.engajamento_medio ?? null, JSON.stringify(m?.dados ?? {}), erro ?? null],
  );
}

/** Atualiza as métricas de todas as contas conectadas (ou só de um cliente). */
export async function atualizarDesempenho(clienteId?: string) {
  if (!socialDisponivel()) throw new BadRequestException('O Hub ainda não está ligado ao servidor de Postagens (SOCIAL_DB).');
  const clientes = await q<{ id: string; slug_postagens: string | null; meta_ad_account: string | null }>(`select id, slug_postagens, meta_ad_account from clientes ${clienteId ? 'where id=$1' : ''}`, clienteId ? [clienteId] : []);
  const porSlug = new Map(clientes.filter((c) => c.slug_postagens).map((c) => [c.slug_postagens!, c.id]));
  const slugs = clienteId ? clientes.map((c) => c.slug_postagens).filter(Boolean) as string[] : null;
  let ok = 0;
  const erros: string[] = [];
  for (const c of contasSocial().filter((x) => x.ativa && (!slugs || slugs.includes(x.slug)))) {
    try {
      const token = fernetAbrir(c.token_cifrado);
      const m = c.plataforma === 'instagram' ? await metricasInstagram(c, token) : await metricasFacebook(c, token);
      await gravar(porSlug.get(c.slug) ?? null, c.slug, c.plataforma, c.externo_id, m);
      ok++;
    } catch (e) {
      const msg = corta((e as Error).message, 300);
      erros.push(`${c.empresa} (${c.plataforma}): ${msg}`);
      await gravar(porSlug.get(c.slug) ?? null, c.slug, c.plataforma, c.externo_id, { nome: c.nome }, msg);
    }
  }
  // Anúncios (precisa de token com ads_read em Configurações › Meta Ads)
  const ads = await lerConfig<{ token?: string }>('meta_ads');
  if (ads.token) {
    for (const cl of clientes.filter((x) => x.meta_ad_account)) {
      const act = cl.meta_ad_account!.startsWith('act_') ? cl.meta_ad_account! : `act_${cl.meta_ad_account}`;
      try {
        const conta = await graph<Linha>(`/${act}`, ads.token, { fields: 'name,currency,account_status' });
        const camp = await graph<{ data: Linha[] }>(`/${act}/insights`, ads.token, { level: 'campaign', date_preset: 'last_30d', fields: 'campaign_id,campaign_name,spend,impressions,reach,clicks,ctr,cpc,actions,cost_per_action_type', limit: '50' });
        const resultados = (a?: Linha[]) => (a ?? []).filter((x) => /lead|onsite_conversion.messaging_conversation_started|purchase/.test(x.action_type)).reduce((s, x) => s + Number(x.value), 0);
        const campanhas = (camp.data ?? []).map((x) => ({ id: x.campaign_id, nome: x.campaign_name, gasto: Number(x.spend ?? 0), impressoes: Number(x.impressions ?? 0), alcance: Number(x.reach ?? 0), cliques: Number(x.clicks ?? 0), ctr: Number(x.ctr ?? 0), cpc: Number(x.cpc ?? 0), resultados: resultados(x.actions) }));
        const gasto = campanhas.reduce((a, x) => a + x.gasto, 0);
        const res = campanhas.reduce((a, x) => a + x.resultados, 0);
        await gravar(cl.id, cl.slug_postagens ?? '-', 'anuncios', act, { nome: conta.name, seguidores: null, publicacoes: campanhas.length, alcance_28: campanhas.reduce((a, x) => a + x.alcance, 0), visitas_perfil_28: null, interacoes_28: res, engajamento_medio: null, dados: { moeda: conta.currency, gasto_30d: gasto, resultados_30d: res, custo_resultado: res ? gasto / res : null, campanhas } });
        ok++;
      } catch (e) {
        erros.push(`Anúncios ${act}: ${(e as Error).message.slice(0, 200)}`);
        await gravar(cl.id, cl.slug_postagens ?? '-', 'anuncios', act, null, (e as Error).message.slice(0, 300));
      }
    }
  }
  return { atualizadas: ok, erros };
}

/** Posts do servidor de Postagens num período (para o planner). */
export function postsSocial(de: string, ate: string, slug?: string): Linha[] {
  return lerSocial<Linha>(
    `select p.id, p.tipo, p.legenda, p.midias, p.agendado_para, p.status, p.permalink, p.erro, p.publicado_em, e.slug, e.nome as empresa, c.plataforma, c.nome as conta
     from posts p join empresas e on e.id=p.empresa_id join contas c on c.id=p.conta_id
     where p.agendado_para >= ? and p.agendado_para < ? ${slug ? 'and e.slug=?' : ''} order by p.agendado_para`,
    de, ate, ...(slug ? [slug] : []),
  ).map((p): Linha => ({ ...p, midias: (() => { try { return JSON.parse(p.midias); } catch { return []; } })() }));
}

/** Post do Hub agendado pelo servidor: quando lá vira "publicado", aqui também. */
export async function sincronizarPublicados() {
  if (!socialDisponivel()) return;
  const pend = await q(`select id, postagem_ref, cliente_id, titulo from conteudo_posts where status='agendado' and postagem_ref ~ '^[0-9,]+$'`);
  for (const p of pend) {
    const ids = String(p.postagem_ref).split(',').map(Number).filter(Boolean);
    if (!ids.length) continue;
    const st = lerSocial<{ status: string; permalink: string | null; publicado_em: string | null }>(`select status, permalink, publicado_em from posts where id in (${ids.map(() => '?').join(',')})`, ...ids);
    if (st.length && st.every((s) => s.status === 'publicado')) {
      await q(`update conteudo_posts set status='publicado', publicado_em=coalesce($2::timestamptz, now()), link_aprovacao=coalesce(link_aprovacao, $3) where id=$1`, [p.id, st[0].publicado_em, st[0].permalink]);
    }
  }
}

export async function ultimoRetrato(clienteId?: string) {
  return q(
    `select distinct on (plataforma, conta_externa) m.*, c.nome as cliente_nome, c.cor as cliente_cor,
       (select seguidores from social_metricas a where a.plataforma=m.plataforma and a.conta_externa=m.conta_externa and a.data <= m.data - 7 and a.seguidores is not null order by a.data desc limit 1) as seguidores_7d,
       (select seguidores from social_metricas a where a.plataforma=m.plataforma and a.conta_externa=m.conta_externa and a.data <= m.data - 28 and a.seguidores is not null order by a.data desc limit 1) as seguidores_28d
     from social_metricas m left join clientes c on c.id=m.cliente_id ${clienteId ? 'where m.cliente_id=$1' : ''}
     order by plataforma, conta_externa, data desc`,
    clienteId ? [clienteId] : [],
  );
}

export async function historico(plataforma: string, externa: string) {
  return q('select data, seguidores, alcance_28, interacoes_28 from social_metricas where plataforma=$1 and conta_externa=$2 order by data limit 120', [plataforma, externa]);
}

export async function q1Cliente(slug: string) {
  return q1('select id, nome from clientes where slug_postagens=$1', [slug]);
}
