import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface Mensagem {
  id: string; direcao: 'entrada' | 'saida' | 'nota'; tipo: string; texto: string | null; status: string; erro: string | null; criadoEm: string; autorId: string | null; porAgente?: boolean;
  idExterno?: string | null; midiaUrl?: string | null; midiaMime?: string | null; midiaNome?: string | null; apagada?: boolean; importada?: boolean;
  reacoes?: { de: 'equipe' | 'contato'; emoji: string }[]; citada?: { id: string; direcao: string; tipo: string; texto: string | null } | null; autor?: string | null; transcricao?: string | null;
}

export interface ConversaItem {
  id: string; telefone: string; nome: string | null; naoLidas: number; fixada: boolean; ultimaMensagemEm: string | null; ultimoTexto: string | null;
  leadId: string | null; leadNome: string | null; leadEtapa: string | null; clienteId: string | null; clienteNome: string | null; clienteCor: string | null; grupo?: boolean;
}

/** Quem está logado (para "assinar com meu nome"). */
export function useEu() {
  const q = useQuery({ queryKey: ['eu'], queryFn: () => api<{ nome: string }>('/auth/eu'), staleTime: 300_000 });
  return { nome: q.data?.nome ?? 'Wide' };
}
