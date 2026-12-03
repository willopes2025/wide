import { BadRequestException, createParamDecorator, ExecutionContext, NotFoundException, SetMetadata } from '@nestjs/common';
import { z, ZodType } from 'zod';

export const PUBLICO = 'publico';
/** Rota sem login (login, webhooks, portal, páginas públicas). */
export const Publico = () => SetMetadata(PUBLICO, true);

export interface Sessao { usuarioId: string; nome: string; email: string }
export const Sess = createParamDecorator((_: unknown, ctx: ExecutionContext): Sessao => ctx.switchToHttp().getRequest().sessao);

export function validar<T>(schema: ZodType<T>, dados: unknown): T {
  const r = schema.safeParse(dados);
  if (!r.success) {
    const p = r.error.issues[0];
    throw new BadRequestException(`${p.path.join('.') || 'dados'}: ${p.message}`);
  }
  return r.data;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function existe(v: any, msg = 'Não encontrado.'): any {
  if (v === null || v === undefined) throw new NotFoundException(msg);
  return v;
}

export const uuid = z.string().uuid();
export const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use AAAA-MM-DD');
export const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
export const so = (v?: string | null) => (v ?? '').replace(/\D/g, '');
