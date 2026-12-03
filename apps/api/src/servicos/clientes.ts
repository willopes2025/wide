import { q, q1 } from '../db/conexao';
import { botaoEmail, enviarEmail, enviarWhatsapp, esc } from './notificar';

export interface ContatoLinha { id: string; nome: string; email: string | null; telefone: string | null; aprova_conteudo: boolean; financeiro: boolean; acesso_portal: boolean; envia_material: boolean }

type Papel = 'aprova_conteudo' | 'financeiro' | 'envia_material' | 'acesso_portal' | 'todos';

/**
 * Manda um aviso para os contatos do cliente que têm aquele papel
 * (e para o WhatsApp de aprovação, quando o assunto é conteúdo).
 * Se nenhum contato tiver o papel, usa o e-mail/telefone do cadastro.
 */
export async function avisarCliente(clienteId: string, papel: Papel, assunto: string, texto: string, link?: string, rotuloLink = 'Abrir') {
  const cli = await q1('select nome, email, telefone, whatsapp_aprovacao from clientes where id=$1', [clienteId]);
  if (!cli) return { enviados: 0, falhas: ['cliente não existe'] };
  const contatos = await q<ContatoLinha>('select * from contatos where cliente_id=$1', [clienteId]);
  const alvo = papel === 'todos' ? contatos : contatos.filter((c) => c[papel]);
  const emails = new Set<string>();
  const fones = new Set<string>();
  for (const c of alvo) {
    if (c.email) emails.add(c.email);
    if (c.telefone) fones.add(c.telefone);
  }
  if (papel === 'aprova_conteudo' && cli.whatsapp_aprovacao) fones.add(cli.whatsapp_aprovacao);
  if (!emails.size && !fones.size) {
    if (cli.email) emails.add(cli.email);
    if (cli.telefone) fones.add(cli.telefone);
  }
  const falhas: string[] = [];
  let enviados = 0;
  for (const e of emails) {
    const r = await enviarEmail(e, assunto, `<p>${esc(texto).replace(/\n/g, '<br>')}</p>${link ? botaoEmail(link, rotuloLink) : ''}`);
    r.ok ? enviados++ : falhas.push(`${e}: ${r.erro}`);
  }
  for (const f of fones) {
    const r = await enviarWhatsapp(f, `${texto}${link ? `\n\n👉 ${link}` : ''}`);
    r.ok ? enviados++ : falhas.push(`${f}: ${r.erro}`);
  }
  return { enviados, falhas };
}

export const reais = (c?: number | null) => (c == null ? '—' : ((c ?? 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
export const dataBR = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '—');
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const nomeMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;
