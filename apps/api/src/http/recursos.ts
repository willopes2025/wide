import { BadRequestException, Body, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { pool, q, q1, registrar } from '../db/conexao';

/**
 * Cadastro genérico: cada recurso diz a tabela, as colunas que podem ser gravadas
 * e como ordenar. As regras de negócio (enviar, aprovar, assinar, cobrar) ficam
 * nos controladores próprios; aqui é só ler, criar, editar e excluir.
 */
type Tipo = 'texto' | 'int' | 'bool' | 'data' | 'ts' | 'json' | 'uuid';
interface Recurso {
  tabela: string;
  colunas: Record<string, Tipo>;
  ordem: string;
  busca?: string[];
  rotulo: (r: Record<string, unknown>) => string;
  /** colunas extras no select (joins simples) */
  extra?: string;
  join?: string;
  aoGravar?: (r: Record<string, unknown>, novo: boolean) => Promise<void>;
}

const CLI = `(select c.nome from clientes c where c.id = t.cliente_id) as cliente_nome, (select c.cor from clientes c where c.id = t.cliente_id) as cliente_cor`;

export const RECURSOS: Record<string, Recurso> = {
  clientes: {
    tabela: 'clientes',
    colunas: {
      nome: 'texto', tipo: 'texto', status: 'texto', razao_social: 'texto', cnpj: 'texto', cnae: 'texto', situacao: 'texto', endereco: 'json', socios: 'json',
      telefone: 'texto', email: 'texto', whatsapp_aprovacao: 'texto', cor: 'texto', marca: 'json', instagram: 'texto', slug_postagens: 'texto', slug_portal: 'texto',
      asaas_customer_id: 'texto', emitir_nfse: 'bool', observacoes: 'texto', cliente_desde: 'data', meta_ad_account: 'texto',
    },
    ordem: 't.tipo desc, t.nome',
    busca: ['nome', 'razao_social', 'cnpj'],
    rotulo: (r) => String(r.nome),
    extra: `(select coalesce(sum(valor_centavos),0) from recorrencias r where r.cliente_id=t.id and r.ativa) as mensal_centavos,
      (select count(*) from chamados h where h.cliente_id=t.id and h.status in ('aberto','andamento','aguardando_cliente')) as chamados_abertos,
      (select count(*) from conteudo_posts p where p.cliente_id=t.id and p.status in ('aprovacao','ajuste')) as aprovacoes_pendentes,
      (select count(*) from cobrancas b where b.cliente_id=t.id and b.status='atrasada') as cobrancas_atrasadas`,
  },
  contatos: {
    tabela: 'contatos',
    colunas: { cliente_id: 'uuid', nome: 'texto', cargo: 'texto', telefone: 'texto', email: 'texto', aprova_conteudo: 'bool', financeiro: 'bool', acesso_portal: 'bool', envia_material: 'bool' },
    ordem: 't.nome',
    busca: ['nome', 'email'],
    rotulo: (r) => String(r.nome),
    extra: CLI,
  },
  servicos: {
    tabela: 'servicos',
    colunas: { nome: 'texto', tipo: 'texto', modelo: 'texto', preco_centavos: 'int', descricao: 'texto', ativo: 'bool' },
    ordem: 't.tipo, t.nome',
    busca: ['nome'],
    rotulo: (r) => String(r.nome),
  },
  leads: {
    tabela: 'leads',
    colunas: {
      nome: 'texto', empresa: 'texto', cnpj: 'texto', telefone: 'texto', email: 'texto', origem: 'texto', interesse: 'texto', etapa: 'texto', valor_estimado_centavos: 'int',
      proxima_acao: 'texto', proxima_acao_em: 'data', motivo_perda: 'texto', observacoes: 'texto', cliente_id: 'uuid',
    },
    ordem: 't.atualizado_em desc',
    busca: ['nome', 'empresa', 'telefone', 'email'],
    rotulo: (r) => String(r.empresa || r.nome),
    extra: `(select count(*) from propostas p where p.lead_id=t.id) as propostas,
      (select coalesce(sum(p.visualizacoes),0) from propostas p where p.lead_id=t.id) as proposta_visualizacoes,
      (select max(p.ultima_visualizacao_em) from propostas p where p.lead_id=t.id) as proposta_vista_em`,
  },
  propostas: {
    tabela: 'propostas',
    colunas: { lead_id: 'uuid', cliente_id: 'uuid', titulo: 'texto', itens: 'json', conteudo: 'texto', mostrar_preco: 'bool', valor_total_centavos: 'int', validade: 'data', status: 'texto', pdf_url: 'texto', video_url: 'texto' },
    ordem: 't.criado_em desc',
    busca: ['titulo'],
    rotulo: (r) => String(r.titulo),
    extra: `${CLI}, (select coalesce(l.empresa, l.nome) from leads l where l.id=t.lead_id) as lead_nome,
      exists(select 1 from proposta_apresentacoes a where a.proposta_id=t.id) as tem_apresentacao`,
  },
  contrato_modelos: {
    tabela: 'contrato_modelos',
    colunas: { nome: 'texto', tipo: 'texto', corpo: 'texto' },
    ordem: 't.nome',
    rotulo: (r) => String(r.nome),
  },
  contratos: {
    tabela: 'contratos',
    colunas: {
      cliente_id: 'uuid', proposta_id: 'uuid', modelo_id: 'uuid', contrato_pai_id: 'uuid', titulo: 'texto', tipo: 'texto', corpo: 'texto', servicos: 'json',
      valor_mensal_centavos: 'int', valor_total_centavos: 'int', parcelas: 'int', dia_vencimento: 'int', inicio: 'data', fim: 'data', renovacao: 'texto', meses_suporte: 'int',
      apos_fim: 'texto', valor_hora_centavos: 'int', custos_externos: 'texto', custos_externos_obs: 'texto', status: 'texto',
    },
    ordem: 't.criado_em desc',
    busca: ['titulo'],
    rotulo: (r) => `#${r.numero} ${r.titulo}`,
    extra: CLI,
  },
  projetos: {
    tabela: 'projetos',
    colunas: {
      cliente_id: 'uuid', contrato_id: 'uuid', nome: 'texto', tipo: 'texto', status: 'texto', inicio: 'data', prazo: 'data', entregue_em: 'data', fim_suporte: 'data',
      repositorio: 'texto', subdominio: 'texto', servidor: 'texto', caminho_servidor: 'texto', stack: 'texto', integracoes: 'json', observacoes: 'texto',
      url_status: 'texto', monitorar: 'bool', modulos: 'json',
    },
    ordem: `case t.status when 'andamento' then 0 when 'homologacao' then 1 when 'treinamento' then 2 when 'planejamento' then 3 when 'suporte' then 4 when 'entregue' then 5 else 6 end, t.prazo nulls last`,
    busca: ['nome', 'subdominio', 'repositorio'],
    rotulo: (r) => String(r.nome),
    extra: `${CLI}, (select count(*) from projeto_etapas e where e.projeto_id=t.id) as etapas_total, (select count(*) from projeto_etapas e where e.projeto_id=t.id and e.status='concluida') as etapas_feitas,
      (select e.nome from projeto_etapas e where e.projeto_id=t.id and e.status<>'concluida' order by e.ordem limit 1) as etapa_atual,
      (select count(*) from jsonb_array_elements(t.modulos) m) as modulos_total, (select count(*) from jsonb_array_elements(t.modulos) m where m->>'status'='pronto') as modulos_prontos,
      (select count(*) from tarefas k where k.projeto_id=t.id and k.status='aberta') as tarefas_abertas,
      (select jsonb_build_object('feitos', pp.retrato->'feitos', 'total', pp.retrato->'total', 'erro', pp.erro, 'sistema', pp.retrato->>'sistema') from projeto_pontes pp where pp.projeto_id=t.id) as ponte`,
  },
  projeto_etapas: {
    tabela: 'projeto_etapas',
    colunas: { projeto_id: 'uuid', nome: 'texto', ordem: 'int', status: 'texto', prazo: 'data', concluida_em: 'data', observacoes: 'texto' },
    ordem: 't.ordem',
    rotulo: (r) => String(r.nome),
  },
  conteudo_planos: {
    tabela: 'conteudo_planos',
    colunas: { cliente_id: 'uuid', mes: 'texto', temas: 'json', frequencia: 'texto', status: 'texto', enviar_ate: 'data', comentario_cliente: 'texto', link_externo: 'texto' },
    ordem: 't.mes desc',
    rotulo: (r) => `Planejamento ${r.mes}`,
    extra: `${CLI}, (select count(*) from conteudo_posts p where p.plano_id=t.id) as posts`,
  },
  conteudo_posts: {
    tabela: 'conteudo_posts',
    colunas: {
      cliente_id: 'uuid', plano_id: 'uuid', data: 'data', hora: 'texto', tema: 'texto', formato: 'texto', titulo: 'texto', roteiro: 'texto', legenda: 'texto', precisa_equipe: 'bool',
      status: 'texto', artes: 'json', link_aprovacao: 'texto', plataformas: 'json', comentario_cliente: 'texto', agendado_para: 'ts', publicado_em: 'ts', postagem_ref: 'texto',
    },
    ordem: 't.data, t.hora nulls last',
    busca: ['titulo', 'legenda', 'tema'],
    rotulo: (r) => String(r.titulo),
    extra: CLI,
  },
  pedidos_material: {
    tabela: 'pedidos_material',
    colunas: { cliente_id: 'uuid', post_id: 'uuid', descricao: 'texto', prazo: 'data', status: 'texto' },
    ordem: 't.prazo nulls last',
    rotulo: (r) => String(r.descricao),
    extra: `${CLI}, (select count(*) from arquivos a where a.pedido_id=t.id) as arquivos`,
  },
  campanhas: {
    tabela: 'campanhas',
    colunas: {
      cliente_id: 'uuid', nome: 'texto', plataforma: 'texto', objetivo: 'texto', status: 'texto', verba_total_centavos: 'int', inicio: 'data', fim: 'data',
      investido_centavos: 'int', impressoes: 'int', cliques: 'int', resultados: 'int', resultado_nome: 'texto', observacoes: 'texto',
    },
    ordem: 't.inicio desc nulls last',
    busca: ['nome'],
    rotulo: (r) => String(r.nome),
    extra: CLI,
  },
  chamados: {
    tabela: 'chamados',
    colunas: {
      cliente_id: 'uuid', projeto_id: 'uuid', titulo: 'texto', descricao: 'texto', solicitante: 'texto', contato: 'texto', origem: 'texto', categoria: 'texto', prioridade: 'texto', status: 'texto', prazo_resposta: 'ts',
    },
    ordem: `case t.status when 'aberto' then 0 when 'andamento' then 1 when 'aguardando_cliente' then 2 else 3 end, case t.prioridade when 'urgente' then 0 when 'alta' then 1 when 'media' then 2 else 3 end, t.criado_em desc`,
    busca: ['titulo', 'descricao', 'solicitante'],
    rotulo: (r) => `#${r.numero} ${r.titulo}`,
    extra: `${CLI}, (select coalesce(sum(minutos),0) from horas h where h.chamado_id=t.id) as minutos`,
  },
  horas: {
    tabela: 'horas',
    colunas: { cliente_id: 'uuid', projeto_id: 'uuid', chamado_id: 'uuid', data: 'data', minutos: 'int', descricao: 'texto', faturavel: 'bool', valor_hora_centavos: 'int' },
    ordem: 't.data desc, t.criado_em desc',
    rotulo: (r) => String(r.descricao),
    extra: CLI,
  },
  recorrencias: {
    tabela: 'recorrencias',
    colunas: { cliente_id: 'uuid', contrato_id: 'uuid', descricao: 'texto', valor_centavos: 'int', dia_vencimento: 'int', inicio: 'data', fim: 'data', parcelas_total: 'int', ativa: 'bool', emitir_nfse: 'bool', dias_antes: 'int' },
    ordem: 't.ativa desc, t.dia_vencimento',
    rotulo: (r) => String(r.descricao),
    extra: CLI,
  },
  cobrancas: {
    tabela: 'cobrancas',
    colunas: { cliente_id: 'uuid', contrato_id: 'uuid', descricao: 'texto', valor_centavos: 'int', vencimento: 'data', status: 'texto', forma: 'texto', pago_em: 'data', valor_pago_centavos: 'int', observacoes: 'texto', competencia: 'texto' },
    ordem: `case t.status when 'atrasada' then 0 when 'enviada' then 1 when 'pendente' then 2 else 3 end, t.vencimento`,
    busca: ['descricao'],
    rotulo: (r) => String(r.descricao),
    extra: CLI,
  },
  custos: {
    tabela: 'custos',
    colunas: { cliente_id: 'uuid', projeto_id: 'uuid', categoria: 'texto', descricao: 'texto', valor_centavos: 'int', recorrente: 'bool', competencia: 'texto', data: 'data', quem_paga: 'texto', observacoes: 'texto' },
    ordem: 't.recorrente desc, t.data desc nulls last',
    busca: ['descricao'],
    rotulo: (r) => String(r.descricao),
    extra: CLI,
  },
  saas_assinaturas: {
    tabela: 'saas_assinaturas',
    colunas: { produto: 'texto', cliente_id: 'uuid', nome: 'texto', plano: 'texto', valor_mensal_centavos: 'int', status: 'texto', inicio: 'data', cancelado_em: 'data', observacoes: 'texto' },
    ordem: 't.produto, t.status, t.nome',
    busca: ['nome', 'plano'],
    rotulo: (r) => String(r.nome),
    extra: CLI,
  },
  tarefas: {
    tabela: 'tarefas',
    colunas: { cliente_id: 'uuid', projeto_id: 'uuid', chamado_id: 'uuid', titulo: 'texto', descricao: 'texto', prazo: 'ts', prioridade: 'texto', status: 'texto' },
    ordem: `case t.status when 'aberta' then 0 else 1 end, t.prazo nulls last, t.criado_em desc`,
    busca: ['titulo'],
    rotulo: (r) => String(r.titulo),
    extra: CLI,
  },
};

function converter(tipo: Tipo, v: unknown) {
  if (v === '' || v === undefined) return null;
  if (v === null) return null;
  switch (tipo) {
    case 'int': {
      const n = Number(v);
      if (!Number.isFinite(n)) throw new BadRequestException('número inválido');
      return Math.round(n);
    }
    case 'bool':
      return v === true || v === 'true' || v === 1;
    case 'data':
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw new BadRequestException('data inválida (AAAA-MM-DD)');
      return String(v);
    case 'json':
      return JSON.stringify(typeof v === 'string' ? JSON.parse(v) : v);
    default:
      return typeof v === 'string' ? v.trim() : v;
  }
}

function rec(nome: string) {
  const r = RECURSOS[nome];
  if (!r) throw new NotFoundException('Recurso desconhecido.');
  return r;
}

export async function listar(nome: string, filtros: Record<string, string>, limite = 500) {
  const r = rec(nome);
  const onde: string[] = [];
  const params: unknown[] = [];
  for (const [k, v] of Object.entries(filtros)) {
    if (v === undefined || v === '') continue;
    if (k === 'busca' && r.busca) {
      params.push(`%${v}%`);
      onde.push('(' + r.busca.map((c) => `t.${c}::text ilike $${params.length}`).join(' or ') + ')');
    } else if (k === 'de' && r.colunas.data) {
      params.push(v);
      onde.push(`t.data >= $${params.length}`);
    } else if (k === 'ate' && r.colunas.data) {
      params.push(v);
      onde.push(`t.data <= $${params.length}`);
    } else if (r.colunas[k] || k === 'id') {
      const vs = v.split(',');
      params.push(vs);
      onde.push(`t.${k}::text = any($${params.length})`);
    }
  }
  const sql = `select t.*${r.extra ? ', ' + r.extra : ''} from ${r.tabela} t ${onde.length ? 'where ' + onde.join(' and ') : ''} order by ${r.ordem} limit ${limite}`;
  return q(sql, params);
}

export async function obter(nome: string, id: string) {
  const r = rec(nome);
  const l = await q1(`select t.*${r.extra ? ', ' + r.extra : ''} from ${r.tabela} t where t.id=$1`, [id]);
  if (!l) throw new NotFoundException('Não encontrado.');
  return l;
}

export async function gravar(nome: string, dados: Record<string, unknown>, id?: string) {
  const r = rec(nome);
  const cols = Object.keys(dados).filter((k) => r.colunas[k]);
  if (!cols.length && id) return obter(nome, id);
  const vals = cols.map((c) => (c === 'cnpj' && dados[c] ? String(dados[c]).replace(/\D/g, '') || null : converter(r.colunas[c], dados[c])));
  let linha: Record<string, unknown> | null;
  try {
    if (id) {
      const extras = r.tabela === 'leads' ? ', atualizado_em=now()' : r.tabela === 'chamados' ? ', atualizado_em=now()' : '';
      linha = await q1(`update ${r.tabela} set ${cols.map((c, i) => `${c}=$${i + 2}`).join(', ')}${extras} where id=$1 returning *`, [id, ...vals]);
      if (!linha) throw new NotFoundException('Não encontrado.');
    } else {
      linha = await q1(`insert into ${r.tabela} (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning *`, vals);
    }
  } catch (e) {
    const err = e as { code?: string; detail?: string; message: string; constraint?: string };
    if (err.code === '23505') throw new BadRequestException('Já existe um registro com esse valor (' + (err.detail ?? err.constraint) + ').');
    if (err.code === '23514') throw new BadRequestException('Valor fora das opções permitidas (' + err.constraint + ').');
    if (err.code === '23502') throw new BadRequestException('Falta um campo obrigatório: ' + err.message.replace(/.*column "([^"]+)".*/, '$1'));
    if (err.code === '23503') throw new BadRequestException('Registro ligado a outro que não existe ou ainda está em uso.');
    throw e;
  }
  if (r.aoGravar) await r.aoGravar(linha!, !id);
  if (!id && linha && 'cliente_id' in linha && r.tabela !== 'contatos') {
    await registrar(linha.cliente_id as string, r.tabela, `Criado: ${r.rotulo(linha)}`, { tipo: r.tabela, id: linha.id as string });
  }
  return obter(nome, linha!.id as string);
}

export async function excluir(nome: string, id: string) {
  const r = rec(nome);
  try {
    const x = await pool.query(`delete from ${r.tabela} where id=$1`, [id]);
    if (!x.rowCount) throw new NotFoundException('Não encontrado.');
  } catch (e) {
    if ((e as { code?: string }).code === '23503') throw new BadRequestException('Não dá para excluir: há registros ligados a este (cobranças, contratos...). Encerre ou cancele em vez de excluir.');
    throw e;
  }
  return { ok: true };
}

@Controller('r')
export class RecursosController {
  @Get(':recurso')
  lista(@Param('recurso') recurso: string, @Query() filtros: Record<string, string>) {
    return listar(recurso, filtros);
  }
  @Get(':recurso/:id')
  um(@Param('recurso') recurso: string, @Param('id') id: string) {
    return obter(recurso, id);
  }
  @Post(':recurso')
  criar(@Param('recurso') recurso: string, @Body() body: Record<string, unknown>) {
    return gravar(recurso, body ?? {});
  }
  @Patch(':recurso/:id')
  editar(@Param('recurso') recurso: string, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    return gravar(recurso, body ?? {}, id);
  }
  @Delete(':recurso/:id')
  apagar(@Param('recurso') recurso: string, @Param('id') id: string) {
    return excluir(recurso, id);
  }
}
