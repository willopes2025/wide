import { diskStorage } from 'multer';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { importarDeArquivo, importarDoServidor } from '../servicos/wa/importar';
import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { q, q1 } from '../db/conexao';
import { ConfigAnthropic, lerConfig } from '../servicos/config';
import { paraOggOpus } from '../servicos/wa/audio';
import { linkMidia, LIMITE_MIDIA, tipoPorMime } from '../servicos/wa/midia';
import { conexao, enviar, garantirConversa, so } from '../servicos/wa/whatsapp';
import { existe, Sess, Sessao, validar } from './comum';

/** Mensagem no formato do chat (o mesmo do sistema da Aritana / Wide Cobranças). */
function msg(m: Record<string, any>, citadas: Map<string, Record<string, any>>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const c = m.cita_id_externo ? citadas.get(m.cita_id_externo) : null;
  return {
    id: m.id, direcao: m.nota ? 'nota' : m.minha ? 'saida' : 'entrada', tipo: m.tipo, texto: m.texto,
    status: m.nota ? 'nota' : m.status === 'falhou' ? 'erro' : m.status, erro: m.erro, criadoEm: m.quando, autorId: null, autor: m.autor,
    idExterno: m.id_externo, midiaUrl: linkMidia(m.midia_caminho), midiaMime: m.midia_mime, midiaNome: m.midia_nome, apagada: m.apagada, transcricao: m.transcricao ?? null,
    reacoes: (m.reacoes ?? []).map((r: { emoji: string; minha: boolean }) => ({ de: r.minha ? 'equipe' : 'contato', emoji: r.emoji })),
    citada: c ? { id: c.id, direcao: c.minha ? 'saida' : 'entrada', tipo: c.tipo, texto: c.texto } : null,
  };
}

async function mensagemPorId(id: string) {
  const m = await q1('select * from wa_mensagens where id=$1', [id]);
  const citadas = new Map<string, Record<string, unknown>>();
  if (m?.cita_id_externo) {
    const c = await q1('select * from wa_mensagens where id_externo=$1', [m.cita_id_externo]);
    if (c) citadas.set(m.cita_id_externo, c);
  }
  return m ? msg(m, citadas) : null;
}

const erro = (e: unknown) => {
  throw new BadRequestException((e as Error).message);
};

@Controller()
export class ChatController {
  @Get('conversas')
  lista(@Query('filtro') filtro?: string, @Query('busca') busca?: string) {
    const onde = ['not c.arquivada'];
    if (filtro === 'nao_lidas') onde.push('c.nao_lidas > 0');
    if (filtro === 'leads') onde.push('c.lead_id is not null and c.cliente_id is null');
    if (filtro === 'clientes') onde.push('c.cliente_id is not null');
    if (filtro === 'sem') onde.push('c.lead_id is null and c.cliente_id is null and not c.grupo');
    if (filtro === 'grupos') onde.push('c.grupo');
    if (filtro === 'conversas') onde.push('not c.grupo');
    if (filtro === 'arquivadas') onde[0] = 'c.arquivada';
    const p: unknown[] = [];
    if (busca) {
      p.push(`%${busca}%`, `%${so(busca) || '-'}%`);
      onde.push('(c.nome ilike $1 or c.telefone like $2 or l.empresa ilike $1 or l.nome ilike $1 or cl.nome ilike $1)');
    }
    return q(
      `select c.id, c.telefone, coalesce(c.nome, l.nome) as nome, c.nao_lidas as "naoLidas", c.fixada, c.ultima_em as "ultimaMensagemEm", c.ultima_previa as "ultimoTexto",
         c.lead_id as "leadId", coalesce(l.empresa, l.nome) as "leadNome", l.etapa as "leadEtapa", c.cliente_id as "clienteId", cl.nome as "clienteNome", cl.cor as "clienteCor", c.grupo
       from wa_conversas c left join leads l on l.id=c.lead_id left join clientes cl on cl.id=c.cliente_id
       where ${onde.join(' and ')} order by c.fixada desc, c.ultima_em desc nulls last limit 300`,
      p,
    );
  }

  @Get('conversas/:id')
  async uma(@Param('id') id: string) {
    const c = existe(await q1('select * from wa_conversas where id=$1', [id]), 'Conversa não encontrada.');
    const ms = (await q('select * from wa_mensagens where conversa_id=$1 order by quando desc limit 400', [id])).reverse();
    const citadas = new Map(ms.map((m) => [m.id_externo, m]));
    const num = await q1('select nome, telefone, estado from wa_numero limit 1');
    return {
      conversa: { naoLidas: c.nao_lidas, telefone: c.telefone, nomeContato: c.nome, fixada: c.fixada, empresaId: 'wide' },
      numero: num?.estado === 'open' ? { nome: num.nome, telefone: num.telefone, provedor: 'evolution' } : null,
      janelaAberta: true,
      agente: null,
      mensagens: ms.map((m) => msg(m, citadas)),
    };
  }

  @Post('conversas/nova')
  async nova(@Body() body: unknown) {
    const b = validar(z.object({ telefone: z.string().min(10), nome: z.string().max(120).optional() }), body);
    let tel = so(b.telefone);
    if (tel.length <= 11) tel = '55' + tel;
    const ja = await q1('select id from wa_conversas where telefone=$1', [tel]);
    if (ja) return { id: ja.id, nova: false };
    const c = await garantirConversa(tel, b.nome || null, true);
    return { id: c.id, nova: true };
  }

  /** Traz o histórico desse número que o servidor do WhatsApp já guardou. */
  @Post('conversas/importar')
  async importar(@Body() body: unknown) {
    const b = validar(z.object({ telefone: z.string().min(10), nome: z.string().max(120).optional(), limite: z.number().int().min(10).max(5000).optional() }), body);
    try {
      return await importarDoServidor(b.telefone, b.nome || null, b.limite ?? 1000);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
  }

  /** Importa o arquivo "Exportar conversa" do celular (.txt ou .zip). */
  @Post('conversas/importar-arquivo')
  @UseInterceptors(FileInterceptor('arquivo', { limits: { fileSize: 2 * 1024 * 1024 * 1024 }, storage: diskStorage({ destination: tmpdir(), filename: (_r, _f, cb) => cb(null, `hub-imp-${randomUUID()}`) }) }))
  async importarArquivo(@UploadedFile() arquivo: { path: string; originalname: string } | undefined, @Body() body: { telefone?: string; nome?: string }) {
    if (!arquivo) throw new BadRequestException('Escolha o arquivo exportado do WhatsApp.');
    try {
      if (!body?.telefone || so(body.telefone).length < 10) throw new Error('Informe o telefone do contato.');
      return await importarDeArquivo(arquivo.path, Buffer.from(arquivo.originalname, 'latin1').toString('utf8'), body.telefone, body.nome || null);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    } finally {
      await rm(arquivo.path, { force: true }).catch(() => undefined);
    }
  }

  @Post('conversas/:id/lida')
  async lida(@Param('id') id: string) {
    await q('update wa_conversas set nao_lidas=0 where id=$1', [id]);
    return { ok: true };
  }

  @Post('conversas/:id/nao-lida')
  async naoLida(@Param('id') id: string) {
    await q('update wa_conversas set nao_lidas=greatest(nao_lidas,1) where id=$1', [id]);
    return { ok: true };
  }

  @Post('conversas/:id/fixar')
  async fixar(@Param('id') id: string, @Body() body: { fixada?: boolean }) {
    await q('update wa_conversas set fixada=$2 where id=$1', [id, !!body?.fixada]);
    return { ok: true };
  }

  @Patch('conversas/:id/contato')
  async renomear(@Param('id') id: string, @Body() body: unknown) {
    const { nome } = validar(z.object({ nome: z.string().min(1).max(120) }), body);
    await q('update wa_conversas set nome=$2 where id=$1', [id, nome]);
    return { ok: true };
  }

  @Delete('conversas/:id')
  async excluir(@Param('id') id: string) {
    await q('delete from wa_conversas where id=$1', [id]);
    return { ok: true };
  }

  /** Texto (ou nota interna). */
  @Post('conversas/:id/mensagens')
  async texto(@Sess() s: Sessao, @Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ texto: z.string().min(1).max(4000), nota: z.boolean().default(false), citadaId: z.string().uuid().nullish(), assinar: z.boolean().default(false) }), body);
    if (b.nota) {
      const n = await q1(`insert into wa_mensagens (conversa_id, minha, tipo, texto, status, nota, autor) values ($1,true,'texto',$2,'nota',true,$3) returning id`, [id, b.texto, s.nome]);
      return mensagemPorId(n.id);
    }
    const cit = b.citadaId ? await q1('select id_externo, minha, texto from wa_mensagens where id=$1', [b.citadaId]) : null;
    const texto = b.assinar ? `*${s.nome}:*\n${b.texto}` : b.texto;
    try {
      const r = await enviar(id, { tipo: 'texto', texto, citar: cit?.id_externo ? { idExterno: cit.id_externo, minha: cit.minha, texto: cit.texto } : undefined }, s.nome);
      const m = await q1('select id from wa_mensagens where id_externo=$1', [r.idExterno]);
      return mensagemPorId(m.id);
    } catch (e) {
      const m = await q1(`insert into wa_mensagens (conversa_id, minha, tipo, texto, status, erro, autor) values ($1,true,'texto',$2,'falhou',$3,$4) returning id`, [id, texto, (e as Error).message, s.nome]);
      return mensagemPorId(m.id);
    }
  }

  /** Arquivo (foto, vídeo, documento) ou áudio gravado no navegador. */
  @Post('conversas/:id/arquivo')
  @UseInterceptors(FileInterceptor('arquivo', { limits: { fileSize: LIMITE_MIDIA } }))
  async arquivo(@Sess() s: Sessao, @Param('id') id: string, @UploadedFile() f: { buffer: Buffer; mimetype: string; originalname: string } | undefined, @Body() body: { legenda?: string; citadaId?: string; voz?: string }) {
    if (!f) throw new BadRequestException('Escolha um arquivo.');
    let conteudo = f.buffer;
    let mime = f.mimetype || 'application/octet-stream';
    let nome = Buffer.from(f.originalname, 'latin1').toString('utf8');
    let tipo = tipoPorMime(mime);
    if (body?.voz === '1') {
      const ogg = await paraOggOpus(conteudo);
      if (ogg) { conteudo = ogg; mime = 'audio/ogg'; nome = 'audio.ogg'; }
      tipo = 'audio';
    }
    const cit = body?.citadaId ? await q1('select id_externo, minha, texto from wa_mensagens where id=$1', [body.citadaId]) : null;
    try {
      const r = await enviar(id, { tipo, texto: body?.legenda, midia: { conteudo, mime, nome }, citar: cit?.id_externo ? { idExterno: cit.id_externo, minha: cit.minha, texto: cit.texto } : undefined }, s.nome);
      const m = await q1('select id from wa_mensagens where id_externo=$1', [r.idExterno]);
      return mensagemPorId(m.id);
    } catch (e) {
      erro(e);
    }
  }

  /** Sugestão de resposta pela IA, com o contexto da conversa e do lead/cliente. */
  @Post('conversas/:id/sugerir')
  async sugerir(@Param('id') id: string) {
    const cfg = await lerConfig<ConfigAnthropic>('anthropic');
    if (!cfg.chave) throw new BadRequestException('Coloque a chave da Anthropic em Configurações › IA.');
    const c = existe(await q1(`select c.*, l.interesse, l.etapa, cl.nome as cliente from wa_conversas c left join leads l on l.id=c.lead_id left join clientes cl on cl.id=c.cliente_id where c.id=$1`, [id]));
    const ms = (await q(`select minha, texto from wa_mensagens where conversa_id=$1 and texto is not null and not nota order by quando desc limit 20`, [id])).reverse();
    const hist = ms.map((m) => `${m.minha ? 'Wide' : 'Contato'}: ${m.texto}`).join('\n');
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.chave, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: cfg.modelo || 'claude-haiku-5-5', max_tokens: 400,
        system: 'Você escreve a próxima resposta de WhatsApp da Wide Inteligência Comercial (CRM, automação de WhatsApp, sistemas sob medida, conteúdo e tráfego com IA). Português do Brasil, curto, direto, simpático e comercial. Não invente preços nem prazos. Responda só com o texto da mensagem.',
        messages: [{ role: 'user', content: `${c.cliente ? `Cliente: ${c.cliente}` : c.etapa ? `Lead na etapa ${c.etapa}. Interesse: ${c.interesse ?? '—'}` : 'Contato novo'}\n\nConversa:\n${hist}\n\nEscreva a próxima mensagem da Wide.` }],
      }),
      signal: AbortSignal.timeout(30_000),
    }).catch(erro);
    const j = await r!.json();
    return { texto: String(j.content?.[0]?.text ?? '').trim() };
  }

  @Post('mensagens/:id/reagir')
  async reagir(@Param('id') id: string, @Body() body: unknown) {
    const { emoji } = validar(z.object({ emoji: z.string().max(8) }), body);
    const m = existe(await q1('select m.*, case when c.grupo then c.telefone || \'@g.us\' else c.telefone end as telefone from wa_mensagens m join wa_conversas c on c.id=m.conversa_id where m.id=$1', [id]));
    if (!m.id_externo) throw new BadRequestException('Mensagem sem id no WhatsApp.');
    const cx = await conexao();
    await cx.reagir!(m.telefone, { idExterno: m.id_externo, minha: m.minha }, emoji).catch(erro);
    await q(`update wa_mensagens set reacoes = (select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(reacoes) x where not (x->>'minha')::boolean) || case when $2='' then '[]'::jsonb else jsonb_build_array(jsonb_build_object('emoji',$2::text,'minha',true)) end where id=$1`, [id, emoji]);
    return { ok: true };
  }

  @Delete('mensagens/:id')
  async apagar(@Param('id') id: string) {
    const m = existe(await q1('select m.*, case when c.grupo then c.telefone || \'@g.us\' else c.telefone end as telefone from wa_mensagens m join wa_conversas c on c.id=m.conversa_id where m.id=$1', [id]));
    if (m.nota || !m.id_externo) {
      await q('delete from wa_mensagens where id=$1', [id]);
      return { ok: true };
    }
    const cx = await conexao();
    await cx.apagar!(m.telefone, { idExterno: m.id_externo, minha: m.minha }).catch(erro);
    await q('update wa_mensagens set apagada=true where id=$1', [id]);
    return { ok: true };
  }

  // ------------------------------------------------------------ respostas rápidas (/atalho)
  @Get('respostas-rapidas')
  respostas() {
    return q(`select id, atalho, texto, null as "empresaId" from respostas_rapidas order by atalho`);
  }

  @Post('respostas-rapidas')
  async novaResposta(@Body() body: unknown) {
    const b = validar(z.object({ atalho: z.string().min(1).max(30), texto: z.string().min(1).max(4000) }), body);
    await q('insert into respostas_rapidas (atalho, texto) values ($1,$2) on conflict (atalho) do update set texto=$2', [b.atalho.replace(/^\//, '').toLowerCase(), b.texto]);
    return { ok: true };
  }

  @Delete('respostas-rapidas/:id')
  async apagarResposta(@Param('id') id: string) {
    await q('delete from respostas_rapidas where id=$1', [id]);
    return { ok: true };
  }
}
