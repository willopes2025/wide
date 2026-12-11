import { q, q1, registrar } from '../db/conexao';
import { prazoResposta } from '../http/suporte.controller';
import { lerConfig } from './config';
import { iaJson } from './ia';
import { transcreverArquivo } from './transcricao';
import { caminhoMidia } from './wa/midia';

/**
 * Triagem do WhatsApp: a IA lê as mensagens que chegam no número da Wide e transforma pedidos,
 * problemas e pendências em tópicos (chamados) no Suporte, ou acrescenta ao tópico que já existe.
 * Espera a pessoa terminar de escrever (90 s sem mensagem nova) antes de ler.
 */
export interface ConfigTriagem { desligada?: boolean }

const ESPERA_MS = 90_000;
const timers = new Map<string, NodeJS.Timeout>();
const lendo = new Set<string>();

export function agendarTriagem(conversaId: string) {
  clearTimeout(timers.get(conversaId));
  timers.set(conversaId, setTimeout(() => { timers.delete(conversaId); void analisarConversa(conversaId).catch((e) => console.error('triagem', e)); }, ESPERA_MS));
}

/** Rede de segurança do agendador: conversas com mensagem nova que ninguém leu (ex.: o servidor reiniciou). */
export async function triarPendentes() {
  const cs = await q(`select id from wa_conversas where not ia_ignorar and ultima_entrada_em is not null
    and ultima_entrada_em > coalesce(ia_lido_ate, now() - interval '1 day') and ultima_entrada_em < now() - interval '2 minutes' limit 20`);
  for (const c of cs) await analisarConversa(c.id).catch((e) => console.error('triagem', e));
}

const PROMPT = `Você é a triagem de suporte da Wide Inteligência Comercial (empresa do Wil: sistemas, CRM, automação de WhatsApp, tráfego pago, conteúdo para Instagram, implantações para clientes).
Você lê as mensagens NOVAS de uma conversa de WhatsApp do número da Wide e decide se viram TÓPICOS para o Wil resolver no Suporte.

Crie tópico só quando há algo que a Wide precisa FAZER ou RESPONDER: pedido, problema, erro no sistema, dúvida que exige ação, aprovação pendente, cobrança, prazo, ajuste de post/anúncio, acesso, reclamação.
NÃO crie tópico para: cumprimento, agradecimento, "ok", conversa pessoal/família/amigos, assunto já resolvido na própria conversa, mensagens que o Wil mandou sem pedido do outro lado, propaganda.
Se o assunto já está num tópico aberto (lista abaixo), não crie outro: use "atualizar" com o número dele.
Se a conversa mostra que o Wil já resolveu um tópico aberto, use "atualizar" com "status":"resolvido".
Um pedido por tópico (se a pessoa pediu 3 coisas diferentes, 3 tópicos). Título curto e acionável, no infinitivo (ex.: "Corrigir valor do boleto da Maria").

Responda JSON:
{"pessoal": true|false,   // true se a conversa é claramente pessoal (família, amigos), sem nada de trabalho
 "acoes": [
   {"tipo":"novo","titulo":"até 70 caracteres","descricao":"o que foi pedido, com os detalhes (valores, nomes, datas) e o que falta fazer","categoria":"erro|duvida|melhoria|financeiro|acesso|conteudo|outro","prioridade":"baixa|media|alta|urgente"},
   {"tipo":"atualizar","numero":123,"nota":"o que mudou","status":"resolvido"}  // status só se mudou
 ]}
Prioridade urgente = sistema parado, venda/atendimento travado, prazo hoje; alta = cliente esperando com prazo curto; baixa = quando der.`;

function hora(d: string | Date) {
  return new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** Lê o que chegou desde a última leitura e cria/atualiza tópicos. */
export async function analisarConversa(conversaId: string) {
  if (lendo.has(conversaId)) return;
  lendo.add(conversaId);
  try {
    if ((await lerConfig<ConfigTriagem>('triagem')).desligada) return;
    const c = await q1(`select w.*, c.nome as cliente_nome, l.nome as lead_nome, l.empresa as lead_empresa
      from wa_conversas w left join clientes c on c.id=w.cliente_id left join leads l on l.id=w.lead_id where w.id=$1`, [conversaId]);
    if (!c || c.ia_ignorar) return;
    if (c.telefone?.includes('@g.us') || c.telefone?.length > 15) return; // grupos ficam de fora
    // Conversa marcada como pessoal pela IA: só volta a ler se virar cliente/lead.
    if (c.ia_pessoal && !c.cliente_id && !c.lead_id) { await q('update wa_conversas set ia_lido_ate=now() where id=$1', [conversaId]); return; }

    const desde = c.ia_lido_ate ?? new Date(Date.now() - 24 * 3600_000);
    const novas = await q(`select * from wa_mensagens where conversa_id=$1 and quando > $2 and not apagada order by quando limit 80`, [conversaId, desde]);
    if (!novas.some((m) => !m.minha)) { await q('update wa_conversas set ia_lido_ate=greatest(coalesce(ia_lido_ate,$2),$2) where id=$1', [conversaId, new Date()]); return; }

    // Áudios recebidos viram texto para a IA ler.
    for (const m of novas) {
      if (m.minha || m.tipo !== 'audio' || m.transcricao || !m.midia_caminho) continue;
      const abs = caminhoMidia(m.midia_caminho);
      if (!abs) continue;
      try {
        const t = await transcreverArquivo(abs, m.midia_nome ?? 'audio.ogg');
        m.transcricao = t.texto;
        await q('update wa_mensagens set transcricao=$2 where id=$1', [m.id, t.texto]);
      } catch { /* sem chave ou falhou: a IA vê só "[áudio]" */ }
    }

    const antes = await q(`select * from (select * from wa_mensagens where conversa_id=$1 and quando <= $2 and not apagada order by quando desc limit 12) x order by quando`, [conversaId, desde]);
    const abertos = await q(`select numero, titulo, status from chamados where status in ('aberto','andamento','aguardando_cliente')
      and (wa_conversa_id=$1 or ($2::uuid is not null and cliente_id=$2)) order by criado_em desc limit 15`, [conversaId, c.cliente_id]);

    const quem = c.cliente_nome ? `cliente ${c.cliente_nome}` : c.lead_nome ? `lead ${c.lead_nome}${c.lead_empresa ? ` (${c.lead_empresa})` : ''}` : 'contato sem cadastro';
    const linha = (m: Record<string, any>) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      const conteudo = m.transcricao ? `[áudio] ${m.transcricao}` : m.texto || `[${m.tipo}${m.midia_nome ? `: ${m.midia_nome}` : ''}]`;
      return `${hora(m.quando)} ${m.minha ? 'WIDE' : (c.nome || 'CONTATO')}: ${conteudo}`;
    };
    const texto = [
      `Conversa com ${c.nome || c.telefone} — ${quem}.`,
      abertos.length ? `Tópicos abertos:\n${abertos.map((a) => `#${a.numero} [${a.status}] ${a.titulo}`).join('\n')}` : 'Tópicos abertos: nenhum.',
      antes.length ? `Contexto (já lido antes):\n${antes.map(linha).join('\n')}` : '',
      `MENSAGENS NOVAS:\n${novas.map(linha).join('\n')}`,
    ].filter(Boolean).join('\n\n');

    const r = await iaJson<{ pessoal?: boolean; acoes?: { tipo: string; titulo?: string; descricao?: string; categoria?: string; prioridade?: string; numero?: number; nota?: string; status?: string }[] }>(PROMPT, texto, 1500);
    if (!r) return; // sem IA configurada ou falhou: tenta de novo no próximo ciclo
    const ultimo = novas[novas.length - 1].quando;

    for (const a of r.acoes ?? []) {
      if (a.tipo === 'novo' && a.titulo) {
        const pr = ['baixa', 'media', 'alta', 'urgente'].includes(a.prioridade ?? '') ? a.prioridade! : 'media';
        const cat = ['erro', 'duvida', 'melhoria', 'financeiro', 'acesso', 'conteudo', 'outro'].includes(a.categoria ?? '') ? a.categoria! : 'outro';
        const ch = await q1(`insert into chamados (cliente_id, titulo, descricao, solicitante, contato, origem, categoria, prioridade, prazo_resposta, wa_conversa_id, criado_pela_ia)
          values ($1,$2,$3,$4,$5,'whatsapp',$6,$7,$8,$9,true) returning id, numero`,
          [c.cliente_id, a.titulo.slice(0, 120), a.descricao ?? null, c.nome ?? c.lead_nome ?? null, c.telefone, cat, pr, await prazoResposta(pr), conversaId]);
        const trecho = novas.filter((m) => !m.minha).slice(-6).map(linha).join('\n');
        await q(`insert into chamado_mensagens (chamado_id, autor, nome, texto) values ($1,'cliente',$2,$3)`, [ch.id, c.nome ?? null, trecho || a.descricao || a.titulo]);
        await q(`insert into chamado_mensagens (chamado_id, autor, nome, texto, interna) values ($1,'sistema','IA',$2,true)`, [ch.id, `Tópico criado pela IA a partir do WhatsApp. ${a.descricao ?? ''}`.trim()]);
        if (c.cliente_id) await registrar(c.cliente_id, 'suporte', `Tópico #${ch.numero} (WhatsApp): ${a.titulo}`, { tipo: 'chamados', id: ch.id });
      } else if (a.tipo === 'atualizar' && a.numero) {
        const ch = await q1(`select id, status from chamados where numero=$1 and (wa_conversa_id=$2 or ($3::uuid is not null and cliente_id=$3))`, [a.numero, conversaId, c.cliente_id]);
        if (!ch) continue;
        if (a.nota) await q(`insert into chamado_mensagens (chamado_id, autor, nome, texto, interna) values ($1,'sistema','IA',$2,true)`, [ch.id, `WhatsApp: ${a.nota}`]);
        if (a.status === 'resolvido' && ch.status !== 'resolvido') {
          await q(`update chamados set status='resolvido', resolvido_em=now(), atualizado_em=now() where id=$1`, [ch.id]);
        } else {
          await q(`update chamados set atualizado_em=now(), status=case when status='aguardando_cliente' then 'aberto' else status end where id=$1`, [ch.id]);
        }
      }
    }
    const pessoal = !!r.pessoal && !(r.acoes ?? []).some((a) => a.tipo === 'novo');
    await q('update wa_conversas set ia_lido_ate=$2, ia_pessoal=$3 where id=$1', [conversaId, ultimo, pessoal]);
  } finally {
    lendo.delete(conversaId);
  }
}
