import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { q, q1 } from '../db/conexao';
import { gravar, listar } from './recursos';
import { abrirChamado } from './suporte.controller';
import { decidirPost } from './conteudo.controller';
import { PainelController } from './painel.controller';
import { ultimoRetrato } from '../servicos/social';

/**
 * MCP do Hub Wide: o Claude conversa com o sistema (Streamable HTTP, JSON-RPC).
 * Endereço: https://hub.wideic.com/v1/mcp — cabeçalho x-api-key com uma chave de Configurações › API.
 */
type Args = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function clientePorNome(nome?: string) {
  if (!nome) return null;
  const c = await q1(`select id, nome from clientes where nome ilike $1 or slug_portal=$2 or slug_postagens=$2 order by length(nome) limit 1`, [`%${nome}%`, nome.toLowerCase()]);
  return c;
}

const FERRAMENTAS: { name: string; description: string; inputSchema: object; fazer: (a: Args) => Promise<unknown> }[] = [
  {
    name: 'resumo',
    description: 'Painel da Wide: a receber, atrasados, receita recorrente, aprovações pendentes, chamados abertos, implantações, tarefas e posts da semana.',
    inputSchema: { type: 'object', properties: {} },
    fazer: () => new PainelController().painel(),
  },
  {
    name: 'desempenho_redes',
    description: 'Desempenho do Instagram/Facebook e dos anúncios de todos os clientes (ou de um): seguidores, variação, alcance, visitas, interações, engajamento e últimos posts.',
    inputSchema: { type: 'object', properties: { cliente: { type: 'string' } } },
    fazer: async (a) => {
      const c = await clientePorNome(a.cliente);
      const r = await ultimoRetrato(c?.id);
      return r.map(({ dados, ...x }) => ({ ...x, ultimos_posts: (dados?.posts ?? []).slice(0, 6), anuncios: dados?.campanhas }));
    },
  },
  {
    name: 'listar_clientes',
    description: 'Lista os clientes da Wide (internos e externos) com mensalidade, chamados abertos e aprovações pendentes.',
    inputSchema: { type: 'object', properties: { busca: { type: 'string' } } },
    fazer: (a) => listar('clientes', { busca: a.busca ?? '' }),
  },
  {
    name: 'ver_cliente',
    description: 'Ficha completa de um cliente pelo nome: contatos, contratos, projetos, cobranças, chamados, posts, custos, margem e histórico.',
    inputSchema: { type: 'object', properties: { cliente: { type: 'string' } }, required: ['cliente'] },
    fazer: async (a) => {
      const c = await clientePorNome(a.cliente);
      if (!c) return 'Cliente não encontrado.';
      const { ClientesController } = await import('./clientes.controller');
      return new ClientesController().ficha(c.id);
    },
  },
  {
    name: 'criar_lead',
    description: 'Cadastra um lead no funil comercial da Wide.',
    inputSchema: { type: 'object', properties: { nome: { type: 'string' }, empresa: { type: 'string' }, telefone: { type: 'string' }, email: { type: 'string' }, origem: { type: 'string', enum: ['site', 'instagram', 'whatsapp', 'indicacao', 'wideleads', 'anuncio', 'evento', 'prospeccao', 'outro'] }, interesse: { type: 'string' }, cnpj: { type: 'string' } }, required: ['nome'] },
    fazer: (a) => gravar('leads', a),
  },
  {
    name: 'abrir_chamado',
    description: 'Abre um chamado de suporte para um cliente (a IA classifica prioridade se não for informada).',
    inputSchema: { type: 'object', properties: { cliente: { type: 'string' }, descricao: { type: 'string' }, titulo: { type: 'string' }, prioridade: { type: 'string', enum: ['baixa', 'media', 'alta', 'urgente'] }, solicitante: { type: 'string' } }, required: ['descricao'] },
    fazer: async (a) => {
      const c = await clientePorNome(a.cliente);
      const ch = await abrirChamado({ cliente_id: c?.id, descricao: a.descricao, titulo: a.titulo, prioridade: a.prioridade, solicitante: a.solicitante, origem: 'api' });
      return { numero: ch.numero, titulo: ch.titulo, prioridade: ch.prioridade, cliente: c?.nome ?? 'não identificado' };
    },
  },
  {
    name: 'criar_tarefa',
    description: 'Cria uma tarefa (opcionalmente ligada a um cliente) com prazo.',
    inputSchema: { type: 'object', properties: { titulo: { type: 'string' }, cliente: { type: 'string' }, prazo: { type: 'string', description: 'AAAA-MM-DD ou AAAA-MM-DD HH:MM' }, prioridade: { type: 'string', enum: ['baixa', 'media', 'alta', 'urgente'] }, descricao: { type: 'string' } }, required: ['titulo'] },
    fazer: async (a) => {
      const c = await clientePorNome(a.cliente);
      return gravar('tarefas', { titulo: a.titulo, descricao: a.descricao, prazo: a.prazo, prioridade: a.prioridade ?? 'media', cliente_id: c?.id });
    },
  },
  {
    name: 'registrar_post',
    description: 'Cadastra ou atualiza um post do planejamento de conteúdo de um cliente (com link da arte e da página de aprovação).',
    inputSchema: {
      type: 'object',
      properties: { cliente: { type: 'string' }, data: { type: 'string', description: 'AAAA-MM-DD' }, titulo: { type: 'string' }, formato: { type: 'string', enum: ['feed', 'carrossel', 'reels', 'story', 'video', 'texto'] }, tema: { type: 'string' }, legenda: { type: 'string' }, artes: { type: 'array', items: { type: 'string' } }, link_aprovacao: { type: 'string' }, status: { type: 'string', enum: ['planejado', 'producao', 'aprovacao', 'ajuste', 'aprovado', 'agendado', 'publicado'] }, id: { type: 'string' } },
      required: ['cliente', 'data', 'titulo'],
    },
    fazer: async (a) => {
      const c = await clientePorNome(a.cliente);
      if (!c) return 'Cliente não encontrado.';
      const plano = await q1('select id from conteudo_planos where cliente_id=$1 and mes=$2', [c.id, String(a.data).slice(0, 7)]);
      const { id, cliente, ...resto } = a; // eslint-disable-line @typescript-eslint/no-unused-vars
      return gravar('conteudo_posts', { ...resto, cliente_id: c.id, plano_id: plano?.id }, id);
    },
  },
  {
    name: 'registrar_aprovacao',
    description: 'Registra que o cliente aprovou ou pediu ajuste numa arte (ex.: respondeu pelo WhatsApp).',
    inputSchema: { type: 'object', properties: { post_id: { type: 'string' }, acao: { type: 'string', enum: ['aprovado', 'ajuste'] }, comentario: { type: 'string' } }, required: ['post_id', 'acao'] },
    fazer: async (a) => {
      await decidirPost(a.post_id, a.acao, a.comentario ?? null, 'Claude (registro)');
      return 'ok';
    },
  },
  {
    name: 'aprovacoes_pendentes',
    description: 'Posts aguardando aprovação ou com ajuste pedido, por cliente.',
    inputSchema: { type: 'object', properties: { cliente: { type: 'string' } } },
    fazer: async (a) => {
      const c = await clientePorNome(a.cliente);
      return q(`select p.id, p.titulo, p.data, p.status, p.comentario_cliente, cl.nome as cliente from conteudo_posts p join clientes cl on cl.id=p.cliente_id where p.status in ('aprovacao','ajuste') and ($1::uuid is null or p.cliente_id=$1) order by p.data`, [c?.id ?? null]);
    },
  },
  {
    name: 'registrar_horas',
    description: 'Lança horas trabalhadas para um cliente.',
    inputSchema: { type: 'object', properties: { cliente: { type: 'string' }, minutos: { type: 'number' }, descricao: { type: 'string' }, faturavel: { type: 'boolean' }, data: { type: 'string' } }, required: ['cliente', 'minutos', 'descricao'] },
    fazer: async (a) => {
      const c = await clientePorNome(a.cliente);
      if (!c) return 'Cliente não encontrado.';
      return gravar('horas', { cliente_id: c.id, minutos: a.minutos, descricao: a.descricao, faturavel: a.faturavel ?? false, data: a.data });
    },
  },
  {
    name: 'atualizar_projeto',
    description: 'Atualiza status, prazo, subdomínio, repositório ou observações de uma implantação/projeto pelo nome.',
    inputSchema: { type: 'object', properties: { projeto: { type: 'string' }, status: { type: 'string', enum: ['planejamento', 'andamento', 'homologacao', 'treinamento', 'entregue', 'suporte', 'pausado', 'cancelado'] }, prazo: { type: 'string' }, subdominio: { type: 'string' }, repositorio: { type: 'string' }, observacoes: { type: 'string' }, etapa_concluida: { type: 'string', description: 'nome da etapa para marcar como concluída' } }, required: ['projeto'] },
    fazer: async (a) => {
      const p = await q1('select id from projetos where nome ilike $1 order by length(nome) limit 1', [`%${a.projeto}%`]);
      if (!p) return 'Projeto não encontrado.';
      if (a.etapa_concluida) await q(`update projeto_etapas set status='concluida', concluida_em=current_date where projeto_id=$1 and nome ilike $2`, [p.id, `%${a.etapa_concluida}%`]);
      const { projeto, etapa_concluida, ...resto } = a; // eslint-disable-line @typescript-eslint/no-unused-vars
      return gravar('projetos', resto, p.id);
    },
  },
];

@Controller('mcp')
export class McpController {
  @Get()
  info(@Res() res: Response) {
    res.status(405).json({ erro: 'Use POST (MCP Streamable HTTP).' });
  }

  @Post()
  @HttpCode(200)
  async rpc(@Body() body: { jsonrpc: string; id?: number | string; method: string; params?: Args }, @Res() res: Response) {
    const responder = (result: unknown) => res.json({ jsonrpc: '2.0', id: body.id ?? null, result });
    const falhar = (code: number, message: string) => res.json({ jsonrpc: '2.0', id: body.id ?? null, error: { code, message } });
    if (body.id === undefined) return res.status(202).end(); // notificação
    switch (body.method) {
      case 'initialize':
        return responder({ protocolVersion: body.params?.protocolVersion ?? '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'hub-wide', version: '1.0.0' }, instructions: 'Sistema interno da Wide Inteligência Comercial: clientes, contratos, implantações, conteúdo, suporte e financeiro.' });
      case 'ping':
        return responder({});
      case 'tools/list':
        return responder({ tools: FERRAMENTAS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case 'tools/call': {
        const f = FERRAMENTAS.find((x) => x.name === body.params?.name);
        if (!f) return falhar(-32602, 'Ferramenta desconhecida.');
        try {
          const r = await f.fazer(body.params?.arguments ?? {});
          return responder({ content: [{ type: 'text', text: typeof r === 'string' ? r : JSON.stringify(r, null, 1) }] });
        } catch (e) {
          return responder({ content: [{ type: 'text', text: `Erro: ${(e as Error).message}` }], isError: true });
        }
      }
      default:
        return falhar(-32601, 'Método não suportado.');
    }
  }
}
