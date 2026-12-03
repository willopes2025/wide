import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { q, q1, registrar } from '../db/conexao';
import { chamarPostagens } from '../servicos/postagens';
import { atualizarDesempenho, contasSocial, historico, lerSocial, socialDisponivel, ultimoRetrato } from '../servicos/social';
import { validar } from './comum';

@Controller('social')
export class SocialController {
  /** Empresas do servidor de Postagens, contas conectadas e o cliente do Hub ligado a cada uma. */
  @Get('conexoes')
  async conexoes() {
    if (!socialDisponivel()) return { disponivel: false, empresas: [] };
    const empresas = lerSocial<{ id: number; slug: string; nome: string }>('select id, slug, nome from empresas order by nome');
    const contas = contasSocial();
    const posts = lerSocial<{ slug: string; agendados: number; publicados: number; erros: number; ultimo: string | null }>(
      `select e.slug, sum(p.status='agendado') as agendados, sum(p.status='publicado') as publicados, sum(p.status='erro') as erros, max(case when p.status='publicado' then p.publicado_em end) as ultimo
       from posts p join empresas e on e.id=p.empresa_id group by e.slug`,
    );
    const clientes = await q('select id, nome, cor, slug_postagens, status from clientes');
    return {
      disponivel: true,
      empresas: empresas.map((e) => ({
        ...e,
        cliente: clientes.find((c) => c.slug_postagens === e.slug) ?? null,
        contas: contas.filter((c) => c.slug === e.slug).map(({ token_cifrado, ...c }) => c), // eslint-disable-line @typescript-eslint/no-unused-vars
        posts: posts.find((p) => p.slug === e.slug) ?? { agendados: 0, publicados: 0, erros: 0, ultimo: null },
      })),
      clientesSemEmpresa: clientes.filter((c) => c.status !== 'encerrado' && (!c.slug_postagens || !empresas.some((e) => e.slug === c.slug_postagens))),
    };
  }

  @Post('link-conexao')
  async link(@Body() body: unknown) {
    const { slug, horas } = validar(z.object({ slug: z.string().min(1), horas: z.number().int().min(1).max(720).default(72) }), body);
    const r = await chamarPostagens('gerar_link_conexao', { empresa: slug, validade_horas: horas });
    const url = r.match(/https?:\/\/[^\s"']+/)?.[0];
    if (!url) throw new BadRequestException(`O servidor não devolveu o link: ${r.slice(0, 200)}`);
    const c = await q1('select id from clientes where slug_postagens=$1', [slug]);
    if (c) await registrar(c.id, 'social', 'Link de conexão do Instagram/Facebook gerado');
    return { url, validade_horas: horas };
  }

  @Post('criar-empresa')
  async criarEmpresa(@Body() body: unknown) {
    const { cliente_id, slug } = validar(z.object({ cliente_id: z.string().uuid(), slug: z.string().regex(/^[a-z0-9-]+$/, 'use letras minúsculas, números e hífen') }), body);
    const c = await q1('select nome from clientes where id=$1', [cliente_id]);
    if (!c) throw new BadRequestException('Cliente não encontrado.');
    await chamarPostagens('criar_empresa', { slug, nome: c.nome });
    await q('update clientes set slug_postagens=$2 where id=$1', [cliente_id, slug]);
    return { ok: true };
  }

  @Post('vincular')
  async vincular(@Body() body: unknown) {
    const { slug, cliente_id } = validar(z.object({ slug: z.string().min(1), cliente_id: z.string().uuid().nullable() }), body);
    await q('update clientes set slug_postagens=null where slug_postagens=$1', [slug]);
    if (cliente_id) await q('update clientes set slug_postagens=$2 where id=$1', [cliente_id, slug]);
    await q('update social_metricas set cliente_id=$2 where empresa_slug=$1', [slug, cliente_id]);
    return { ok: true };
  }

  @Get('limite/:conta')
  async limite(@Param('conta') conta: string) {
    return { texto: await chamarPostagens('limite_instagram', { conta_id: Number(conta) }) };
  }

  @Get('desempenho')
  desempenho(@Query('cliente_id') clienteId?: string) {
    return ultimoRetrato(clienteId || undefined);
  }

  @Get('historico')
  hist(@Query('plataforma') plataforma: string, @Query('conta') conta: string) {
    return historico(plataforma, conta);
  }

  @Post('atualizar')
  atualizar(@Body() body: { cliente_id?: string }) {
    return atualizarDesempenho(body?.cliente_id || undefined);
  }
}
