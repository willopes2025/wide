import { BadRequestException, Body, Controller, Get, Param, Post } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { q, q1 } from '../db/conexao';
import { testarAsaas } from '../servicos/asaas';
import { gravarConfig, lerConfigPublica, SEGREDOS, urlPublica } from '../servicos/config';
import { enviarEmail, enviarWhatsapp } from '../servicos/notificar';
import { chamarPostagens } from '../servicos/postagens';
import { iaJson } from '../servicos/ia';
import { validar } from './comum';

const CHAVES = ['empresa', 'triagem', ...Object.keys(SEGREDOS)];

@Controller('config')
export class ConfigController {
  @Get()
  async tudo() {
    const r: Record<string, unknown> = {};
    for (const k of CHAVES) r[k] = await lerConfigPublica(k);
    return { ...r, webhookAsaas: `${urlPublica()}/v1/webhooks/asaas?token=${(r.asaas as { webhookToken?: string })?.webhookToken ?? '(gere o token)'}`, mcp: `${urlPublica()}/v1/mcp`, entradaChamados: `${urlPublica()}/v1/entrada/chamado` };
  }

  @Post(':chave')
  async salvar(@Param('chave') chave: string, @Body() body: Record<string, unknown>) {
    if (!CHAVES.includes(chave)) throw new BadRequestException('Configuração desconhecida.');
    if (chave === 'asaas' && body.gerarToken) body = { ...body, webhookToken: randomBytes(18).toString('hex') };
    delete body.gerarToken;
    await gravarConfig(chave, body ?? {});
    return lerConfigPublica(chave);
  }

  @Post('testar/:chave')
  async testar(@Param('chave') chave: string, @Body() body: { destino?: string }) {
    const pegar = (e: unknown) => ({ ok: false, erro: (e as Error).message });
    switch (chave) {
      case 'asaas':
        return testarAsaas().catch(pegar);
      case 'smtp':
        if (!body?.destino) throw new BadRequestException('Informe um e-mail para o teste.');
        return enviarEmail(body.destino, 'Teste do Hub Wide', '<p>Se chegou, o e-mail está funcionando. ✅</p>');
      case 'whatsapp':
        if (!body?.destino) throw new BadRequestException('Informe um número para o teste.');
        return enviarWhatsapp(body.destino, 'Teste do Hub Wide ✅');
      case 'postagens':
        return chamarPostagens('listar_empresas', {}).then((t) => ({ ok: true, resposta: t.slice(0, 1500) })).catch(pegar);
      case 'github': {
        const { lerConfig } = await import('../servicos/config');
        const c = await lerConfig<{ token?: string }>('github');
        if (!c.token) return { ok: false, erro: 'Sem token.' };
        const r = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${c.token}`, 'user-agent': 'HubWide' } });
        return r.ok ? { ok: true, conta: (await r.json()).login } : { ok: false, erro: `GitHub HTTP ${r.status}` };
      }
      case 'anthropic': {
        const r = await iaJson<{ ok: boolean }>('Teste.', 'Responda {"ok": true}');
        return r ? { ok: true } : { ok: false, erro: 'Sem resposta (confira a chave).' };
      }
      default:
        throw new BadRequestException('Nada para testar.');
    }
  }

  // ------------------------------------------------------------ chaves de API (MCP e entrada de chamados)
  @Get('api/chaves')
  chaves() {
    return q('select id, nome, prefixo, ativa, usada_em, criado_em from api_chaves order by criado_em desc');
  }

  @Post('api/chaves')
  async criarChave(@Body() body: unknown) {
    const { nome } = validar(z.object({ nome: z.string().min(2) }), body);
    const chave = 'wh_' + randomBytes(24).toString('base64url');
    await q('insert into api_chaves (nome, hash, prefixo) values ($1,$2,$3)', [nome, createHash('sha256').update(chave).digest('hex'), chave.slice(0, 7)]);
    return { chave, aviso: 'Copie agora: ela não aparece de novo.' };
  }

  @Post('api/chaves/:id/desativar')
  async desativar(@Param('id') id: string) {
    await q('update api_chaves set ativa=false where id=$1', [id]);
    return { ok: true };
  }

  @Get('envios')
  envios() {
    return q('select * from envios_log order by em desc limit 100');
  }

  @Get('resumo-uso')
  async uso() {
    return q1(`select (select count(*) from clientes) as clientes, (select count(*) from envios_log where not ok and em > now() - interval '7 days') as falhas_envio`);
  }
}
