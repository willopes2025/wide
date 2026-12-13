import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { q, q1 } from '../db/conexao';
import { enfileirar } from '../servicos/transcricao';
import { iaJson } from '../servicos/ia';

const BASE = 'Você escreve em português do Brasil, claro e direto, só com o que está na transcrição (não invente nomes, números, datas ou decisões). Áudio transcrito pode ter erros: corrija palavras óbvias. Use texto simples com títulos em MAIÚSCULAS e listas com "- ". Responda JSON {"texto": "..."}.';
const PROMPT_RESUMO = `${BASE}
Faça um RESUMO da conversa/reunião/áudio:
RESUMO (3 a 5 frases do essencial)
PONTOS PRINCIPAIS (lista)
PRÓXIMOS PASSOS (lista do que ficou para fazer, com quem e quando se foi dito; omita a seção se não houver)`;
const PROMPT_ATA = `${BASE}
Faça a ATA no formato formal:
ATA DE REUNIÃO — <assunto>
Data: <data> | Participantes: <nomes citados ou "não identificados">
PAUTA (assuntos tratados, em lista)
DISCUSSÃO (por assunto: o que foi falado, em poucas linhas cada)
DECISÕES (lista; "Nenhuma decisão registrada" se não houver)
ENCAMINHAMENTOS (lista: tarefa — responsável — prazo; use "a definir" quando não foi dito)
PENDÊNCIAS / DÚVIDAS EM ABERTO (lista; omita se não houver)`;
import { existe, validar } from './comum';

type Arq = { path: string; originalname: string };

/** Transcrever áudios e vídeos baixados de outros sistemas (WhatsApp, ligações, reuniões…). */
@Controller('transcricoes')
export class TranscricoesController {
  @Get()
  lista() {
    return q(`select t.id, t.arquivo, t.titulo, t.status, t.erro, t.segundos, t.provedor, t.criado_em, t.feita_em, left(t.texto, 240) as previa,
      t.cliente_id, c.nome as cliente_nome, c.cor as cliente_cor
      from transcricoes t left join clientes c on c.id=t.cliente_id order by t.criado_em desc limit 300`);
  }

  @Get(':id')
  async um(@Param('id') id: string) {
    return existe(await q1(`select t.*, c.nome as cliente_nome from transcricoes t left join clientes c on c.id=t.cliente_id where t.id=$1`, [id]));
  }

  @Post()
  // Vídeos podem ser grandes: vão direto para o disco (até 4 GB cada) e são apagados depois de transcritos.
  @UseInterceptors(FilesInterceptor('arquivos', 30, { limits: { fileSize: 4 * 1024 * 1024 * 1024 }, storage: diskStorage({ destination: tmpdir(), filename: (_r, _f, cb) => cb(null, `hub-up-${randomUUID()}`) }) }))
  async enviar(@UploadedFiles() arquivos: Arq[], @Body() body: { cliente_id?: string }) {
    if (!arquivos?.length) throw new BadRequestException('Escolha pelo menos um arquivo de áudio.');
    const nome = (f: Arq) => Buffer.from(f.originalname, 'latin1').toString('utf8');
    const ids = await enfileirar(arquivos.map((f) => ({ conteudo: f.path, nome: nome(f) })), { cliente_id: body?.cliente_id || null });
    return { ids };
  }

  /** Links do YouTube (um por linha). O servidor baixa só o som e transcreve. */
  @Post('links')
  async links(@Body() body: unknown) {
    const b = validar(z.object({ links: z.string().min(8).max(5000), cliente_id: z.string().uuid().nullish() }), body);
    const lista = [...new Set(b.links.split(/[\s,]+/).map((x) => x.trim()).filter((x) => /^https?:\/\/\S+\.\S+/i.test(x)))].slice(0, 30);
    if (!lista.length) throw new BadRequestException('Cole pelo menos um link de vídeo (ex.: https://www.youtube.com/watch?v=...).');
    const ids = await enfileirar(lista.map((l) => ({ conteudo: '', nome: l, link: l })), { cliente_id: b.cliente_id ?? null });
    return { ids };
  }

  /** Transcrição colada (ex.: a que o próprio YouTube mostra em "Mostrar transcrição"). Tira os horários e junta as linhas. */
  @Post('texto')
  async texto(@Body() body: unknown) {
    const b = validar(z.object({ texto: z.string().min(20).max(2_000_000), titulo: z.string().max(300).nullish(), cliente_id: z.string().uuid().nullish() }), body);
    const linhas = b.texto.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
    const hora = /^(\d{1,2}:)?\d{1,2}:\d{2}$/;
    const tempos = linhas.filter((l) => hora.test(l)).map((l) => l.split(':').reduce((a, n) => a * 60 + Number(n), 0));
    const limpo = linhas
      .filter((l) => !hora.test(l) && !/^\d+ (segundos?|minutos?|horas?)(,? \d+ (segundos?|minutos?))*$/i.test(l))
      .map((l) => l.replace(/^(\d{1,2}:)?\d{1,2}:\d{2}\s+/, ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .replace(/([.!?])\s+/g, '$1\n')
      .trim();
    const titulo = b.titulo?.trim() || 'Transcrição colada';
    const r = await q1<{ id: string }>(
      `insert into transcricoes (arquivo, titulo, cliente_id, status, texto, segundos, provedor, feita_em) values ($1,$1,$2,'feita',$3,$4,'colada',now()) returning id`,
      [titulo, b.cliente_id ?? null, limpo, tempos.length ? Math.max(...tempos) : null],
    );
    return { id: r!.id };
  }

  /** Gera (ou refaz) o resumo ou a ata a partir do texto transcrito. */
  @Post(':id/gerar')
  async gerar(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ tipo: z.enum(['resumo', 'ata']), instrucao: z.string().max(500).optional() }), body);
    const t = existe(await q1('select t.*, c.nome as cliente_nome from transcricoes t left join clientes c on c.id=t.cliente_id where t.id=$1', [id]));
    if (!t.texto) throw new BadRequestException('Esta transcrição ainda não tem texto.');
    const quando = new Date(t.criado_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    const contexto = `Título: ${t.titulo ?? t.arquivo}\nData: ${quando}${t.cliente_nome ? `\nCliente: ${t.cliente_nome}` : ''}${b.instrucao ? `\nPedido extra: ${b.instrucao}` : ''}\n\nTRANSCRIÇÃO:\n${String(t.texto).slice(0, 120_000)}`;
    const r = await iaJson<{ texto: string }>(b.tipo === 'ata' ? PROMPT_ATA : PROMPT_RESUMO, contexto, 4000);
    if (!r?.texto) throw new BadRequestException('A IA não respondeu. Confira a chave em Configurações (IA ou Transcrição com OpenAI) e tente de novo.');
    await q(`update transcricoes set ${b.tipo}=$2 where id=$1`, [id, r.texto.trim()]);
    return { texto: r.texto.trim() };
  }

  @Patch(':id')
  async mudar(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ titulo: z.string().max(200).optional(), cliente_id: z.string().uuid().nullable().optional(), texto: z.string().optional(), resumo: z.string().nullable().optional(), ata: z.string().nullable().optional() }), body);
    const sets: string[] = [];
    const vals: unknown[] = [id];
    for (const [k, v] of Object.entries(b)) { vals.push(v); sets.push(`${k}=$${vals.length}`); }
    if (sets.length) await q(`update transcricoes set ${sets.join(', ')} where id=$1`, vals);
    return { ok: true };
  }

  @Delete(':id')
  async apagar(@Param('id') id: string) {
    await q('delete from transcricoes where id=$1', [id]);
    return { ok: true };
  }
}
