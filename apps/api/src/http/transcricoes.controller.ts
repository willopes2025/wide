import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { q, q1 } from '../db/conexao';
import { enfileirar } from '../servicos/transcricao';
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

  @Patch(':id')
  async mudar(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ titulo: z.string().max(200).optional(), cliente_id: z.string().uuid().nullable().optional(), texto: z.string().optional() }), body);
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
