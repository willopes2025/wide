import { BadRequestException, Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { conferirProjeto, conferirTodos, enderecoStatus } from '../servicos/monitor';
import { desligarPonte, lerImplantacao, ligarPonte, marcarPasso } from '../servicos/implantacao';
import { existe } from './comum';
import { q1 } from '../db/conexao';
import { z } from 'zod';
import { q, registrar } from '../db/conexao';
import { RECURSOS } from './recursos';
import { validar } from './comum';

/** Etapas padrão de cada tipo de implantação (da negociação ao treinamento). */
export const ETAPAS: Record<string, string[]> = {
  sistema: ['Kickoff e onboarding', 'Levantamento e escopo', 'Acessos e infraestrutura (repositório, subdomínio, VPS)', 'Desenvolvimento', 'Integrações', 'Migração de dados', 'Homologação com o cliente', 'Treinamento da equipe', 'Entrega e manual', 'Acompanhamento pós-entrega'],
  crm: ['Kickoff e onboarding', 'Mapeamento do funil', 'Configuração do CRM', 'Conexão dos números de WhatsApp', 'Automações e cadências', 'Importação de contatos', 'Treinamento da equipe', 'Acompanhamento'],
  automacao: ['Kickoff', 'Desenho do fluxo', 'Construção', 'Testes', 'Ativação', 'Acompanhamento'],
  conteudo: ['Kickoff e ficha da marca', 'Acesso às contas (Instagram/Facebook)', 'Conexão no servidor de Postagens', 'Pilares e temas', 'Primeiro planejamento aprovado', 'Rotina mensal'],
  trafego: ['Kickoff', 'Acesso ao gerenciador de anúncios e pixel', 'Públicos e verba', 'Criativos aprovados', 'Campanhas no ar', 'Primeiro relatório'],
  saas: ['Cadastro e plano', 'Configuração da conta', 'Treinamento', 'Acompanhamento'],
  outro: ['Kickoff', 'Execução', 'Entrega'],
};

export async function criarEtapas(projetoId: string, tipo: string) {
  const lista = ETAPAS[tipo] ?? ETAPAS.outro;
  for (const [i, nome] of lista.entries()) await q('insert into projeto_etapas (projeto_id, nome, ordem) values ($1,$2,$3)', [projetoId, nome, i + 1]);
}

RECURSOS.projetos.aoGravar = async (r, novo) => {
  if (novo) await criarEtapas(r.id as string, r.tipo as string);
};
RECURSOS.projeto_etapas.aoGravar = async (r) => {
  if (r.status === 'concluida' && !r.concluida_em) await q('update projeto_etapas set concluida_em=current_date where id=$1', [r.id]);
  if (r.status === 'concluida') {
    const p = await q('select cliente_id, nome from projetos where id=$1', [r.projeto_id]);
    if (p[0]) await registrar(p[0].cliente_id, 'implantacao', `${p[0].nome}: etapa "${r.nome}" concluída`, { tipo: 'projetos', id: r.projeto_id as string });
  }
};

@Controller('projetos')
export class ProjetosController {
  /** Implantação completa: dados, etapas, módulos, status no ar, último commit, tarefas e chamados. */
  @Get(':id/completo')
  async completo(@Param('id') id: string) {
    const p = existe(await q1('select p.*, c.nome as cliente_nome, c.cor as cliente_cor from projetos p join clientes c on c.id=p.cliente_id where p.id=$1', [id]), 'Projeto não encontrado.');
    const [etapas, tarefas, chamados, horas, ponte] = await Promise.all([
      q('select * from projeto_etapas where projeto_id=$1 order by ordem', [id]),
      q(`select * from tarefas where projeto_id=$1 order by status, prazo nulls last`, [id]),
      q(`select id, numero, titulo, status, prioridade, criado_em from chamados where projeto_id=$1 order by criado_em desc limit 20`, [id]),
      q1(`select coalesce(sum(minutos),0)::int as minutos from horas where projeto_id=$1`, [id]),
      q1(`select (retrato->>'feitos')::int as feitos, (retrato->>'total')::int as total from projeto_pontes where projeto_id=$1`, [id]),
    ]);
    return { ...p, endereco: enderecoStatus(p), etapas, tarefas, chamados, minutos: horas.minutos, ponte: ponte ?? null };
  }

  /** Passos da implantação lidos ao vivo do sistema do cliente (mesmo formato da tela de lá). */
  @Get(':id/implantacao')
  implantacao(@Param('id') id: string) {
    return lerImplantacao(id);
  }

  @Post(':id/implantacao/ponte')
  async ponte(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ url: z.string().url(), chave: z.string().optional() }), body);
    try {
      return await ligarPonte(id, b.url, b.chave);
    } catch (e) {
      throw new BadRequestException(`Não consegui ler o sistema: ${(e as Error).message}`);
    }
  }

  @Delete(':id/implantacao/ponte')
  async semPonte(@Param('id') id: string) {
    await desligarPonte(id);
    return { ok: true };
  }

  @Post(':id/implantacao/:chave')
  async marcar(@Param('id') id: string, @Param('chave') chave: string, @Body() body: unknown) {
    const b = validar(z.object({ valor: z.string(), nota: z.string().nullish() }), body);
    try {
      return await marcarPasso(id, chave, b.valor, b.nota, 'Wil');
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
  }

  @Post(':id/conferir')
  conferir(@Param('id') id: string) {
    return conferirProjeto(id);
  }

  @Post('conferir-todos')
  async todos() {
    await conferirTodos();
    return { ok: true };
  }

  /** Lista de entregas/módulos para finalizar: adicionar, mudar status, remover. */
  @Post(':id/modulos')
  async modulos(@Param('id') id: string, @Body() body: unknown) {
    const b = validar(z.object({ acao: z.enum(['adicionar', 'status', 'remover', 'varios']), nome: z.string().optional(), nomes: z.array(z.string()).optional(), modulo_id: z.string().optional(), status: z.enum(['pendente', 'andamento', 'pronto']).optional(), obs: z.string().nullish(), grupo: z.string().nullish(), descricao: z.string().nullish(), nome_novo: z.string().optional() }), body);
    const p = existe(await q1('select modulos, cliente_id, nome from projetos where id=$1', [id]));
    let lista: { id: string; nome: string; status: string; obs?: string | null; pronto_em?: string | null; grupo?: string | null; descricao?: string | null }[] = p.modulos ?? [];
    if (b.acao === 'adicionar' && b.nome) lista.push({ id: randomUUID(), nome: b.nome, status: 'pendente', obs: b.obs ?? null, grupo: b.grupo ?? null, descricao: b.descricao ?? null });
    if (b.acao === 'varios') for (const n of b.nomes ?? []) if (n.trim()) lista.push({ id: randomUUID(), nome: n.trim(), status: 'pendente', grupo: b.grupo ?? null });
    if (b.acao === 'remover') lista = lista.filter((m) => m.id !== b.modulo_id);
    if (b.acao === 'status') {
      lista = lista.map((m) => (m.id === b.modulo_id ? { ...m, status: b.status ?? m.status, obs: b.obs !== undefined ? b.obs : m.obs, grupo: b.grupo !== undefined ? b.grupo : m.grupo, descricao: b.descricao !== undefined ? b.descricao : m.descricao, nome: b.nome_novo?.trim() || m.nome, pronto_em: b.status === 'pronto' ? new Date().toISOString().slice(0, 10) : b.status ? null : m.pronto_em } : m));
      const m = lista.find((x) => x.id === b.modulo_id);
      if (m && b.status === 'pronto') await registrar(p.cliente_id, 'implantacao', `${p.nome}: "${m.nome}" pronto`, { tipo: 'projetos', id });
    }
    await q('update projetos set modulos=$2 where id=$1', [id, JSON.stringify(lista)]);
    return lista;
  }

  @Post(':id/reordenar')
  async reordenar(@Param('id') id: string, @Body() body: unknown) {
    const { ids } = validar(z.object({ ids: z.array(z.string().uuid()) }), body);
    for (const [i, e] of ids.entries()) await q('update projeto_etapas set ordem=$3 where id=$1 and projeto_id=$2', [e, id, i + 1]);
    return { ok: true };
  }
}
