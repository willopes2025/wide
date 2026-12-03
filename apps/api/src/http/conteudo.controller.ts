import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { q, q1, registrar } from '../db/conexao';
import { avisarCliente, nomeMes } from '../servicos/clientes';
import { urlPortal } from '../servicos/config';
import { avisarWide } from '../servicos/notificar';
import { agendarPost } from '../servicos/postagens';
import { postsSocial } from '../servicos/social';
import { existe, Publico, validar } from './comum';

/** Data limite para mandar o planejamento: 10 dias antes de o mês começar. */
export function enviarAte(mes: string) {
  const d = new Date(`${mes}-01T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 10);
  return d.toISOString().slice(0, 10);
}

export const linkPlano = (token: string) => `${urlPortal()}/portal/aprovar/${token}`;

/** Muda o status de um post e registra o histórico. */
export async function decidirPost(postId: string, acao: 'aprovado' | 'ajuste', comentario: string | null, autor: string) {
  const p = existe(await q1('select * from conteudo_posts where id=$1', [postId]), 'Post não encontrado.');
  if (acao === 'aprovado') await q(`update conteudo_posts set status='aprovado', aprovado_em=now(), comentario_cliente=coalesce($2, comentario_cliente) where id=$1`, [postId, comentario]);
  else await q(`update conteudo_posts set status='ajuste', comentario_cliente=$2 where id=$1`, [postId, comentario]);
  await q('insert into aprovacoes (post_id, acao, comentario, autor) values ($1,$2,$3,$4)', [postId, acao, comentario, autor]);
  await registrar(p.cliente_id, 'conteudo', `${acao === 'aprovado' ? 'Arte aprovada' : 'Ajuste pedido'}: ${p.titulo}${comentario ? ` — "${comentario}"` : ''}`, { tipo: 'conteudo_posts', id: postId });
  return p;
}

@Controller()
export class ConteudoController {
  /** Cria o planejamento do mês (já com a data limite de envio). */
  @Post('conteudo/planos')
  async criarPlano(@Body() body: unknown) {
    const b = validar(z.object({ cliente_id: z.string().uuid(), mes: z.string().regex(/^\d{4}-\d{2}$/), temas: z.array(z.string()).default([]), frequencia: z.string().optional() }), body);
    const ja = await q1('select id from conteudo_planos where cliente_id=$1 and mes=$2', [b.cliente_id, b.mes]);
    if (ja) return ja;
    const p = await q1('insert into conteudo_planos (cliente_id, mes, temas, frequencia, enviar_ate) values ($1,$2,$3,$4,$5) returning *', [b.cliente_id, b.mes, JSON.stringify(b.temas), b.frequencia ?? null, enviarAte(b.mes)]);
    await registrar(b.cliente_id, 'conteudo', `Planejamento de ${nomeMes(b.mes)} criado`, { tipo: 'conteudo_planos', id: p.id });
    return p;
  }

  /** Gera os posts do mês nos dias escolhidos, revezando os temas. */
  @Post('conteudo/planos/:id/gerar-posts')
  async gerar(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ dias_semana: z.array(z.number().int().min(0).max(6)).min(1), hora: z.string().optional(), formato: z.string().default('feed'), especiais: z.array(z.object({ dia_semana: z.number().int(), tema: z.string() })).default([]) }), body);
    const plano = existe(await q1('select * from conteudo_planos where id=$1', [id]));
    const temas: string[] = plano.temas?.length ? plano.temas : ['Conteúdo'];
    const [ano, mes] = plano.mes.split('-').map(Number);
    const fim = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    let i = 0;
    let criados = 0;
    for (let d = 1; d <= fim; d++) {
      const dt = new Date(Date.UTC(ano, mes - 1, d));
      const ds = dt.getUTCDay();
      if (!b.dias_semana.includes(ds)) continue;
      const data = dt.toISOString().slice(0, 10);
      if (await q1('select 1 from conteudo_posts where plano_id=$1 and data=$2', [id, data])) continue;
      const especial = b.especiais.find((e) => e.dia_semana === ds);
      const tema = especial?.tema ?? temas[i++ % temas.length];
      await q('insert into conteudo_posts (cliente_id, plano_id, data, hora, tema, formato, titulo) values ($1,$2,$3,$4,$5,$6,$7)', [plano.cliente_id, id, data, b.hora ?? null, tema, b.formato, tema]);
      criados++;
    }
    return { criados };
  }

  /** Manda o planejamento para a cliente aprovar (link único do mês). */
  @Post('conteudo/planos/:id/enviar')
  async enviarPlano(@Param('id') id: string) {
    const p = existe(await q1('select * from conteudo_planos where id=$1', [id]));
    const n = await q1('select count(*)::int as n from conteudo_posts where plano_id=$1', [id]);
    if (!n.n) throw new BadRequestException('O planejamento está sem posts. Gere ou cadastre os posts antes de enviar.');
    const link = linkPlano(p.token);
    await q(`update conteudo_planos set status='enviado', enviado_em=now() where id=$1`, [id]);
    await q('insert into aprovacoes (plano_id, acao, autor) values ($1,$2,$3)', [id, 'enviado', 'Wide']);
    const r = await avisarCliente(p.cliente_id, 'aprova_conteudo', `Planejamento de ${nomeMes(p.mes)}`, `Olá! O planejamento de conteúdo de ${nomeMes(p.mes)} está pronto para você aprovar. São ${n.n} publicações. Abra o link, veja os temas e aprove ou peça ajustes.`, link, 'Ver e aprovar');
    await registrar(p.cliente_id, 'conteudo', `Planejamento de ${nomeMes(p.mes)} enviado para aprovação`, { tipo: 'conteudo_planos', id });
    return { link, ...r };
  }

  /** Manda as artes prontas para aprovação (no mesmo link do mês). */
  @Post('conteudo/posts/enviar-aprovacao')
  async enviarArtes(@Body() body: unknown) {
    const { ids } = validar(z.object({ ids: z.array(z.string().uuid()).min(1) }), body);
    const posts = await q('select p.*, pl.token as plano_token from conteudo_posts p left join conteudo_planos pl on pl.id=p.plano_id where p.id = any($1)', [ids]);
    const semArte = posts.filter((p) => !(p.artes ?? []).length && !p.link_aprovacao);
    if (semArte.length) throw new BadRequestException(`Falta arte em: ${semArte.map((p) => p.titulo).join(', ')}.`);
    const porCliente = new Map<string, typeof posts>();
    for (const p of posts) porCliente.set(p.cliente_id, [...(porCliente.get(p.cliente_id) ?? []), p]);
    const resultado = [];
    for (const [clienteId, lista] of porCliente) {
      await q(`update conteudo_posts set status='aprovacao', enviado_aprovacao_em=now() where id = any($1)`, [lista.map((p) => p.id)]);
      for (const p of lista) await q('insert into aprovacoes (post_id, acao, autor) values ($1,$2,$3)', [p.id, 'enviado', 'Wide']);
      const link = lista[0].plano_token ? linkPlano(lista[0].plano_token) : lista[0].link_aprovacao || `${urlPortal()}/portal/post/${lista[0].token}`;
      const r = await avisarCliente(clienteId, 'aprova_conteudo', 'Artes para aprovar', `Olá! ${lista.length === 1 ? 'A arte' : `${lista.length} artes`} de ${lista.map((p) => p.titulo).join(', ')} ${lista.length === 1 ? 'está pronta' : 'estão prontas'} para aprovação.`, link, 'Ver artes');
      await registrar(clienteId, 'conteudo', `${lista.length} arte(s) enviada(s) para aprovação`);
      resultado.push({ clienteId, link, ...r });
    }
    return resultado;
  }

  /** Aprovação registrada pela Wide (quando a cliente aprova pelo WhatsApp). */
  @Post('conteudo/posts/:id/decidir')
  async decidir(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ acao: z.enum(['aprovado', 'ajuste']), comentario: z.string().nullish() }), body);
    await decidirPost(id, b.acao, b.comentario ?? null, 'Wide (registro manual)');
    return { ok: true };
  }

  /** Agenda no servidor de Postagens (Instagram/Facebook). */
  @Post('conteudo/posts/:id/agendar')
  async agendar(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ quando: z.string().nullish() }), body ?? {});
    const p = existe(await q1('select p.*, c.slug_postagens from conteudo_posts p join clientes c on c.id=p.cliente_id where p.id=$1', [id]));
    if (p.status !== 'aprovado') throw new BadRequestException('Só agende posts aprovados pela cliente.');
    if (!p.slug_postagens) throw new BadRequestException('Preencha o "slug no servidor de Postagens" no cadastro do cliente.');
    const artes: string[] = (p.artes ?? []).filter((u: string) => /^https?:\/\//.test(u));
    if (!artes.length && p.formato !== 'texto') throw new BadRequestException('As artes precisam ser links públicos (https) para publicar.');
    const quando = b.quando ?? (p.hora ? `${p.data} ${p.hora}` : `${p.data} 18:00`);
    const r = await agendarPost({ empresa: p.slug_postagens, formato: p.formato, legenda: p.legenda ?? '', midias: artes, plataformas: p.plataformas ?? ['instagram'], quando });
    const ids = [...r.matchAll(/"?(?:post_)?id"?\s*[:=]\s*(\d+)/gi)].map((m) => m[1]);
    await q(`update conteudo_posts set status='agendado', agendado_para=($2::text)::timestamp at time zone 'America/Sao_Paulo', postagem_ref=$3 where id=$1`, [id, quando.replace(/(\d{2})\/(\d{2})\/(\d{4})/, '$3-$2-$1'), ids.length ? ids.join(',') : r.slice(0, 500)]);
    await registrar(p.cliente_id, 'conteudo', `Post agendado para ${quando}: ${p.titulo}`, { tipo: 'conteudo_posts', id });
    return { ok: true, resposta: r };
  }

  @Get('conteudo/calendario')
  async calendario(@Query('mes') mes: string, @Query('cliente_id') clienteId?: string) {
    if (!/^\d{4}-\d{2}$/.test(mes ?? '')) throw new BadRequestException('mes=AAAA-MM');
    const hub = await q(
      `select p.*, c.nome as cliente_nome, c.cor as cliente_cor from conteudo_posts p join clientes c on c.id=p.cliente_id
       where to_char(p.data,'YYYY-MM')=$1 and ($2::uuid is null or p.cliente_id=$2) order by p.data, c.nome`,
      [mes, clienteId || null],
    );
    // Posts que estão no servidor de Postagens (agendados ou publicados por lá, inclusive pelo Claude).
    const clientes = await q(`select id, nome, cor, slug_postagens from clientes where slug_postagens is not null and ($1::uuid is null or id=$1)`, [clienteId || null]);
    const ligados = new Set(hub.flatMap((p) => String(p.postagem_ref ?? '').split(',').filter(Boolean)));
    const d = new Date(`${mes}-01T03:00:00Z`);
    const fim = new Date(d);
    fim.setUTCMonth(fim.getUTCMonth() + 1);
    const externos = clientes.length
      ? postsSocial(d.toISOString(), fim.toISOString())
          .filter((x) => clientes.some((c) => c.slug_postagens === x.slug) && !ligados.has(String(x.id)))
          .map((x) => {
            const c = clientes.find((k) => k.slug_postagens === x.slug)!;
            const local = new Date(new Date(x.agendado_para).getTime() - 3 * 3600_000).toISOString();
            return {
              id: `s${x.id}`, externo: true, social_id: x.id, cliente_id: c.id, cliente_nome: c.nome, cliente_cor: c.cor, data: local.slice(0, 10), hora: local.slice(11, 16),
              titulo: (x.legenda || x.tipo || 'Post').split('\n')[0].slice(0, 60), legenda: x.legenda, formato: x.tipo === 'reel' ? 'reels' : x.tipo === 'imagem' ? 'feed' : x.tipo,
              status: x.status === 'publicado' ? 'publicado' : x.status === 'erro' ? 'erro' : x.status === 'cancelado' ? 'cancelado' : 'agendado',
              artes: x.midias, plataforma: x.plataforma, conta: x.conta, permalink: x.permalink, erro: x.erro,
            };
          })
      : [];
    return [...hub, ...externos].sort((a, b) => `${a.data}${a.hora ?? ''}`.localeCompare(`${b.data}${b.hora ?? ''}`));
  }

  @Get('conteudo/historico/:postId')
  historico(@Param('postId') postId: string) {
    return q('select * from aprovacoes where post_id=$1 order by em desc', [postId]);
  }

  // ---------------------------------------------------------------- página pública de aprovação do mês
  @Publico()
  @Get('publico/plano/:token')
  async verPlano(@Param('token') token: string) {
    const p = existe(await q1('select pl.*, c.nome as cliente_nome, c.cor, c.marca from conteudo_planos pl join clientes c on c.id=pl.cliente_id where pl.token=$1', [token]), 'Link inválido.');
    const posts = await q(
      `select id, data, hora, tema, formato, titulo, roteiro, legenda, precisa_equipe, status, artes, link_aprovacao, comentario_cliente from conteudo_posts where plano_id=$1 and status<>'cancelado' order by data, hora nulls last`,
      [p.id],
    );
    return { cliente: p.cliente_nome, cor: p.cor, logo: p.marca?.logo ?? null, mes: p.mes, mes_nome: nomeMes(p.mes), temas: p.temas, frequencia: p.frequencia, status: p.status, comentario: p.comentario_cliente, posts };
  }

  @Publico()
  @Post('publico/plano/:token/decidir')
  async decidirPlano(@Param('token') token: string, @Body() body: unknown) {
    const b = validar(z.object({ acao: z.enum(['aprovado', 'ajustes']), comentario: z.string().max(4000).nullish(), nome: z.string().max(80).nullish() }), body);
    const p = existe(await q1('select * from conteudo_planos where token=$1', [token]), 'Link inválido.');
    await q(`update conteudo_planos set status=$2, comentario_cliente=$3, aprovado_em=case when $2='aprovado' then now() else aprovado_em end where id=$1`, [p.id, b.acao, b.comentario ?? null]);
    await q('insert into aprovacoes (plano_id, acao, comentario, autor) values ($1,$2,$3,$4)', [p.id, b.acao === 'aprovado' ? 'aprovado' : 'ajuste', b.comentario ?? null, b.nome ?? 'Cliente']);
    if (b.acao === 'aprovado') await q(`update conteudo_posts set status='producao' where plano_id=$1 and status='planejado'`, [p.id]);
    const cli = await q1('select nome from clientes where id=$1', [p.cliente_id]);
    await registrar(p.cliente_id, 'conteudo', `Planejamento de ${nomeMes(p.mes)}: ${b.acao === 'aprovado' ? 'aprovado' : 'pediu ajustes'}${b.comentario ? ` — "${b.comentario}"` : ''}`);
    await avisarWide(`Planejamento ${b.acao === 'aprovado' ? 'aprovado ✅' : 'com ajustes ✏️'}`, `${cli?.nome} — ${nomeMes(p.mes)}${b.comentario ? `\n"${b.comentario}"` : ''}`);
    return { ok: true };
  }

  @Publico()
  @Post('publico/plano/:token/post/:postId')
  async decidirPostPublico(@Param('token') token: string, @Param('postId') postId: string, @Body() body: unknown) {
    const b = validar(z.object({ acao: z.enum(['aprovado', 'ajuste']), comentario: z.string().max(4000).nullish(), nome: z.string().max(80).nullish() }), body);
    const p = existe(await q1('select pl.id, c.nome from conteudo_planos pl join clientes c on c.id=pl.cliente_id where pl.token=$1', [token]), 'Link inválido.');
    const post = existe(await q1('select status from conteudo_posts where id=$1 and plano_id=$2', [postId, p.id]), 'Post não encontrado.');
    if (!['aprovacao', 'ajuste', 'aprovado'].includes(post.status)) throw new BadRequestException('Este post ainda não tem arte para aprovar.');
    const r = await decidirPost(postId, b.acao, b.comentario ?? null, b.nome ?? 'Cliente');
    await avisarWide(b.acao === 'aprovado' ? 'Arte aprovada ✅' : 'Ajuste pedido ✏️', `${p.nome} — ${r.titulo} (${r.data.split('-').reverse().join('/')})${b.comentario ? `\n"${b.comentario}"` : ''}`);
    return { ok: true };
  }
}
