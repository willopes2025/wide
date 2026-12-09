import { Controller, Get, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController, GuardaLogin } from './http/auth';
import { ClientesController } from './http/clientes.controller';
import { FilaController } from './http/fila.controller';
import { TranscricoesController } from './http/transcricoes.controller';
import { ComercialController } from './http/comercial.controller';
import { Publico } from './http/comum';
import { ConfigController } from './http/config.controller';
import { ConteudoController } from './http/conteudo.controller';
import { ContratosController } from './http/contratos.controller';
import { FinanceiroController } from './http/financeiro.controller';
import { McpController } from './http/mcp.controller';
import { PainelController } from './http/painel.controller';
import { PortalController } from './http/portal.controller';
import { RecursosController } from './http/recursos';
import { SuporteController } from './http/suporte.controller';
import { PonteSuporteController } from './http/ponte-suporte.controller';
import { ProjetosController } from './http/projetos.controller';
import { SocialController } from './http/social.controller';
import { WhatsappController } from './http/whatsapp.controller';
import { ChatController } from './http/chat.controller';

@Controller('saude')
class SaudeController {
  @Publico()
  @Get()
  ok() {
    return { ok: true, sistema: 'Hub Wide' };
  }
}

@Module({
  controllers: [
    SaudeController, AuthController, RecursosController, ClientesController, ComercialController, ContratosController, ProjetosController,
    ConteudoController, SuporteController, PonteSuporteController, FinanceiroController, PainelController, PortalController, ConfigController, McpController, SocialController, WhatsappController, ChatController, FilaController, TranscricoesController,
  ],
  providers: [{ provide: APP_GUARD, useClass: GuardaLogin }],
})
export class AppModule {}
