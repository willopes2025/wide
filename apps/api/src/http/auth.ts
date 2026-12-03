import { BadRequestException, Body, CanActivate, Controller, ExecutionContext, Get, Inject, Injectable, Post, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { q, q1 } from '../db/conexao';
import { PUBLICO, Publico, Sess, Sessao, validar } from './comum';

export const jwt = new JwtService({ secret: process.env.JWT_SECRET || 'dev-somente', signOptions: { expiresIn: '7d' } });

/**
 * Três jeitos de entrar:
 *  - painel (Wil): e-mail + senha → token "u"
 *  - portal (contato do cliente): e-mail + código → token "c" (só rotas /portal)
 *  - chave de API (MCP do Hub e entrada de chamados): cabeçalho x-api-key
 */
@Injectable()
export class GuardaLogin implements CanActivate {
  constructor(@Inject(Reflector) private reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(PUBLICO, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    // A chave pode vir no cabeçalho ou na URL (?chave=), para conectores que não deixam pôr cabeçalho.
    const chave = String(req.headers['x-api-key'] ?? req.query?.chave ?? '');
    if (chave) {
      const k = await q1('update api_chaves set usada_em=now() where hash=$1 and ativa returning id, nome', [createHash('sha256').update(chave).digest('hex')]);
      if (!k) throw new UnauthorizedException('Chave de API inválida.');
      req.sessao = { usuarioId: 'api', nome: `API: ${k.nome}`, email: '' } satisfies Sessao;
      return true;
    }
    const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
    if (!token) throw new UnauthorizedException('Faça login.');
    let p: { sub: string; t: string };
    try {
      p = await jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Sessão expirada. Entre de novo.');
    }
    if (p.t !== 'u') throw new UnauthorizedException('Acesso só do painel da Wide.');
    const u = await q1('select id, nome, email, ativo from usuarios where id=$1', [p.sub]);
    if (!u || !u.ativo) throw new UnauthorizedException('Usuário desativado.');
    req.sessao = { usuarioId: u.id, nome: u.nome, email: u.email } satisfies Sessao;
    return true;
  }
}

const Login = z.object({ email: z.string().email(), senha: z.string().min(1) });

@Controller('auth')
export class AuthController {
  @Publico()
  @Post('login')
  async login(@Body() body: unknown) {
    const { email, senha } = validar(Login, body);
    const u = await q1('select * from usuarios where email=$1', [email.toLowerCase()]);
    const erro = new UnauthorizedException('E-mail ou senha incorretos.');
    if (!u || !u.ativo) throw erro;
    if (u.bloqueado_ate && new Date(u.bloqueado_ate) > new Date()) throw new UnauthorizedException('Muitas tentativas. Tente de novo em 15 minutos.');
    const ok = await bcrypt.compare(senha, u.senha_hash);
    if (ok) await q('update usuarios set tentativas=0, bloqueado_ate=null where id=$1', [u.id]);
    else await q(`update usuarios set tentativas=tentativas+1, bloqueado_ate=case when tentativas+1>=5 then now()+interval '15 minutes' end where id=$1`, [u.id]);
    if (!ok) throw erro;
    return { token: await jwt.signAsync({ sub: u.id, t: 'u' }) };
  }

  @Get('eu')
  eu(@Sess() s: Sessao) {
    return { id: s.usuarioId, nome: s.nome, email: s.email };
  }

  @Post('senha')
  async trocar(@Sess() s: Sessao, @Body() body: unknown) {
    const b = validar(z.object({ atual: z.string(), nova: z.string().min(8, 'mínimo de 8 caracteres') }), body);
    const u = await q1('select senha_hash from usuarios where id=$1', [s.usuarioId]);
    if (!u || !(await bcrypt.compare(b.atual, u.senha_hash))) throw new BadRequestException('Senha atual incorreta.');
    await q('update usuarios set senha_hash=$2 where id=$1', [s.usuarioId, await bcrypt.hash(b.nova, 10)]);
    return { ok: true };
  }
}

/** Confere a senha do Wil (para revelar acessos do cofre). */
export async function conferirSenha(usuarioId: string, senha: string) {
  const u = await q1('select senha_hash from usuarios where id=$1', [usuarioId]);
  return !!u && (await bcrypt.compare(senha, u.senha_hash));
}
