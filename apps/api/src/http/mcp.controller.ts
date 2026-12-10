import { lerImplantacao, marcarPasso } from '../servicos/implantacao';
import { gravarClassificacao, montarFila } from '../servicos/fila';
import { Body, Controller, Get, HttpCode, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { q, q1 } from '../db/conexao';
import { gravar, listar } from './recursos';
import { abrirChamado } from './suporte.controller';
import { decidirPost } from './conteudo.controller';
import { PainelController } from './painel.controller';
import { atualizarDesempenho, ultimoRetrato } from '../servicos/social';
import { RECURSOS, excluir, obter } from './recursos';
import { enviar as enviarWa, garantirConversa } from '../servicos/wa/whatsapp';
import { ComercialController } from './comercial.controller';
import { ContratosController } from './contratos.controller';
import { ConteudoController } from './conteudo.controller';
import { SuporteController } from './suporte.controller';
import { SocialController } from './social.controller';
import { enviarAoAsaas, marcarPaga, gerarRecorrencias } from '../servicos/financeiro';
import { listarVisitas } from '../servicos/propostas';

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

const NOMES = Object.keys(RECURSOS);
const DESCR_RECURSOS = Object.entries(RECURSOS).map(([k, r]) => `${k}: ${Object.keys(r.colunas).join(', ')}`).join(' | ');
const SESSAO_MCP = { usuarioId: 'mcp', nome: 'Claude', email: '' };

const FERRAMENTAS: { name: string; description: string; inputSchema: object; fazer: (a: Args) => Promise<unknown> }[] = [
  // ------------------------------------------------ acesso genérico a tudo
  {
    name: 'listar_registros',
    description: `Lista registros de qualquer cadastro do Hub com filtros (coluna=valor; vários valores separados por vírgula; "busca" para texto). Cadastros e colunas: ${DESCR_RECURSOS}. Valores em centavos; datas AAAA-MM-DD.`,
    inputSchema: { type: 'object', properties: { recurso: { type: 'string', enum: NOMES }, filtros: { type: 'object', additionalProperties: { type: 'string' } }, limite: { type: 'number' } }, required: ['recurso'] },
    fazer: async (a) => (await listar(a.recurso, a.filtros ?? {})).slice(0, a.limite ?? 100),
  },
  {
    name: 'ver_registro',
    description: 'Um registro de qualquer cadastro pelo id.',
    inputSchema: { type: 'object', properties: { recurso: { type: 'string', enum: NOMES }, id: { type: 'string' } }, required: ['recurso', 'id'] },
    fazer: (a) => obter(a.recurso, a.id),
  },
  {
    name: 'salvar_registro',
    description: 'Cria (sem id) ou atualiza (com id) um registro de qualquer cadastro: clientes, contatos, leads, propostas, contratos, projetos, etapas, posts, planejamentos, campanhas, chamados, horas, mensalidades, cobranças, custos, assinaturas SaaS, tarefas, serviços. Valores em centavos.',
    inputSchema: { type: 'object', properties: { recurso: { type: 'string', enum: NOMES }, id: { type: 'string' }, dados: { type: 'object' } }, required: ['recurso', 'dados'] },
    fazer: (a) => gravar(a.recurso, a.dados ?? {}, a.id),
  },
  {
    name: 'excluir_registro',
    description: 'Exclui um registro (só use quando o Wil pedir).',
    inputSchema: { type: 'object', properties: { recurso: { type: 'string', enum: NOMES }, id: { type: 'string' } }, required: ['recurso', 'id'] },
    fazer: (a) => excluir(a.recurso, a.id),
  },
  // ------------------------------------------------ ações
  {
    name: 'executar_acao',
    description: `Executa uma ação do Hub. Ações e parâmetros:
- converter_lead {id} · enviar_proposta {id} · contrato_da_proposta {id}
- gerar_contrato {id, modelo_id} · enviar_contrato {id}
- criar_planejamento {cliente_id, mes, temas[]} · gerar_posts {plano_id, dias_semana[0-6], hora, especiais[{dia_semana,tema}]} · enviar_planejamento {plano_id}
- enviar_artes {ids[]} · decidir_post {id, acao: aprovado|ajuste, comentario} · agendar_post {id, quando?}
- responder_chamado {id, texto, interna?, status?, minutos?, faturavel?}
- enviar_cobranca {id} (Asaas) · baixa_cobranca {id, data?, valor_centavos?} · gerar_mensalidades {}
- atualizar_metricas {cliente_id?} · link_conexao_meta {slug}
- whatsapp_enviar {telefone, texto} (pelo número da Wide)`,
    inputSchema: { type: 'object', properties: { acao: { type: 'string' }, parametros: { type: 'object' } }, required: ['acao'] },
    fazer: async (a) => {
      const p = a.parametros ?? {};
      switch (a.acao) {
        case 'converter_lead': return new ComercialController().converter(p.id, {});
        case 'enviar_proposta': return new ComercialController().enviarProposta(p.id);
        case 'contrato_da_proposta': return new ComercialController().gerarContrato(p.id);
        case 'gerar_contrato': return new ContratosController().gerar(p.id, { modelo_id: p.modelo_id });
        case 'enviar_contrato': return new ContratosController().enviar(p.id);
        case 'criar_planejamento': return new ConteudoController().criarPlano(p);
        case 'gerar_posts': return new ConteudoController().gerar(p.plano_id, p);
        case 'enviar_planejamento': return new ConteudoController().enviarPlano(p.plano_id);
        case 'enviar_artes': return new ConteudoController().enviarArtes({ ids: p.ids });
        case 'decidir_post': return new ConteudoController().decidir(p.id, p);
        case 'agendar_post': return new ConteudoController().agendar(p.id, { quando: p.quando });
        case 'responder_chamado': return new SuporteController().responder(p.id, p);
        case 'enviar_cobranca': return enviarAoAsaas(p.id);
        case 'baixa_cobranca': await marcarPaga(p.id, p.valor_centavos ?? null, p.data ?? new Date().toISOString().slice(0, 10), 'manual'); return 'ok';
        case 'gerar_mensalidades': return gerarRecorrencias();
        case 'atualizar_metricas': return atualizarDesempenho(p.cliente_id);
        case 'link_conexao_meta': return new SocialController().link({ slug: p.slug });
        case 'whatsapp_enviar': {
          let tel = String(p.telefone ?? '').replace(/\D/g, '');
          if (tel.length <= 11) tel = '55' + tel;
          const c = await garantirConversa(tel, null, true);
          return enviarWa(c.id, { tipo: 'texto', texto: p.texto }, SESSAO_MCP.nome);
        }
        default: return `Ação desconhecida: ${a.acao}`;
      }
    },
  },
  {
    name: 'calendario_conteudo',
    description: 'Planner do mês (AAAA-MM): posts do Hub e do servidor de Postagens, opcionalmente de um cliente.',
    inputSchema: { type: 'object', properties: { mes: { type: 'string' }, cliente: { type: 'string' } }, required: ['mes'] },
    fazer: async (a) => {
      const c = await clientePorNome(a.cliente);
      const l = await new ConteudoController().calendario(a.mes, c?.id);
      return l.map((x: Args) => ({ id: x.id, data: x.data, hora: x.hora, cliente: x.cliente_nome, titulo: x.titulo, formato: x.formato, status: x.status, externo: !!x.externo }));
    },
  },
  {
    name: 'conversas_whatsapp',
    description: 'Conversas do WhatsApp da Wide (CRM): lista as recentes ou mostra as mensagens de uma (conversa_id).',
    inputSchema: { type: 'object', properties: { conversa_id: { type: 'string' }, filtro: { type: 'string', enum: ['nao_lidas', 'leads', 'clientes'] } } },
    fazer: async (a) => {
      if (a.conversa_id) return q(`select quando, minha, tipo, texto from wa_mensagens where conversa_id=$1 order by quando desc limit 60`, [a.conversa_id]);
      return q(`select c.id, c.telefone, c.nome, c.nao_lidas, c.ultima_em, c.ultima_previa, l.empresa as lead, l.etapa, cl.nome as cliente from wa_conversas c left join leads l on l.id=c.lead_id left join clientes cl on cl.id=c.cliente_id
        where not c.arquivada ${a.filtro === 'nao_lidas' ? 'and c.nao_lidas>0' : a.filtro === 'leads' ? 'and c.lead_id is not null and c.cliente_id is null' : a.filtro === 'clientes' ? 'and c.cliente_id is not null' : ''} order by c.ultima_em desc nulls last limit 50`);
    },
  },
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
    name: 'visitas_proposta',
    description: 'Quando e quantas vezes o cliente abriu o link da proposta (apresentação), com aparelho e tempo na página. Use o id da proposta.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    fazer: async (a) => ({ proposta: await q1('select id, titulo, visualizacoes, primeira_visualizacao_em, ultima_visualizacao_em from propostas where id=$1', [a.id]), aberturas: await listarVisitas(a.id) }),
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
  {
    name: 'fila_pendencias',
    description: 'Fila única das pendências de implantação de todas as lojas/clientes, separada em urgente, importante e circunstancial, na ordem de tratar.',
    inputSchema: { type: 'object', properties: { prioridade: { type: 'string', enum: ['urgente', 'importante', 'circunstancial'] }, limite: { type: 'number' } } },
    fazer: async (a) => {
      const f = await montarFila();
      const it = f.itens.filter((i) => !i.adiado_ate && (!a.prioridade || i.prioridade === a.prioridade)).slice(0, Number(a.limite) || 30);
      return { totais: f.totais, itens: it.map((i) => ({ projeto_id: i.projeto_id, prioridade: i.prioridade, projeto: i.projeto, grupo: i.grupo, titulo: i.titulo, detalhe: i.detalhe, situacao: i.rotulo, chave: i.chave, motivo: i.motivo, link: i.link })) };
    },
  },
  {
    name: 'classificar_pendencias',
    description: 'Grava a prioridade (urgente, importante, circunstancial) e o motivo de pendências da fila. Use fila_pendencias antes para pegar projeto_id e chave. Não muda o que o Wil escolheu à mão.',
    inputSchema: { type: 'object', properties: { itens: { type: 'array', items: { type: 'object', properties: { projeto_id: { type: 'string' }, chave: { type: 'string' }, prioridade: { type: 'string', enum: ['urgente', 'importante', 'circunstancial'] }, motivo: { type: 'string' } }, required: ['projeto_id', 'chave', 'prioridade'] } } }, required: ['itens'] },
    fazer: async (a) => gravarClassificacao(a.itens as never),
  },
  {
    name: 'ver_implantacao',
    description: 'Passo a passo do que falta na implantação de um sistema (lido ao vivo da tela de Implantação do sistema do cliente, ou a lista de entregas do Hub).',
    inputSchema: { type: 'object', properties: { projeto: { type: 'string', description: 'nome da implantação, ex.: Aritana' } }, required: ['projeto'] },
    fazer: async (a) => {
      const p = await q1('select id, nome, modulos from projetos where nome ilike $1 order by length(nome) limit 1', [`%${a.projeto}%`]);
      if (!p) return 'Projeto não encontrado.';
      const r = await lerImplantacao(p.id);
      return { projeto: p.nome, sistema: r.retrato, erro: r.erro, entregas_hub: p.modulos };
    },
  },
  {
    name: 'marcar_passo_implantacao',
    description: 'Marca a situação de um passo da implantação direto no sistema do cliente (vale no site e no Hub). Use ver_implantacao antes para pegar a chave e os valores aceitos (opcoes).',
    inputSchema: { type: 'object', properties: { projeto: { type: 'string' }, chave: { type: 'string' }, valor: { type: 'string' }, nota: { type: 'string' } }, required: ['projeto', 'chave', 'valor'] },
    fazer: async (a) => {
      const p = await q1('select id from projetos where nome ilike $1 order by length(nome) limit 1', [`%${a.projeto}%`]);
      if (!p) return 'Projeto não encontrado.';
      const r = await marcarPasso(p.id, String(a.chave), String(a.valor), a.nota as string | undefined, 'Claude');
      return { ok: true, feitos: r.retrato?.feitos, total: r.retrato?.total };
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
