const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const reais = (centavos: number) => brl.format((centavos ?? 0) / 100);
export const reaisCurto = (centavos: number) => {
  const v = (centavos ?? 0) / 100;
  if (v >= 1_000_000) return `R$ ${(v / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (v >= 10_000) return `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return brl.format(v);
};

export function telefone(d?: string | null) {
  if (!d) return '';
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) {
    const n = d.slice(4);
    return `(${d.slice(2, 4)}) ${n.slice(0, n.length - 4)}-${n.slice(-4)}`;
  }
  return '+' + d;
}

export function documento(d?: string | null) {
  if (!d) return '';
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return d;
}

export function data(iso?: string | null) {
  if (!iso) return '';
  const s = iso.slice(0, 10).split('-');
  return `${s[2]}/${s[1]}/${s[0]}`;
}

/** "agora", "há 5 min", "14:32", "ontem", "12/11" */
export function quando(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 60_000;
  if (diff < 1) return 'agora';
  if (diff < 60) return `há ${Math.floor(diff)} min`;
  const hoje = new Date();
  if (d.toDateString() === hoje.toDateString()) return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const ontem = new Date(hoje.getTime() - 86_400_000);
  if (d.toDateString() === ontem.toDateString()) return 'ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function iniciais(nome?: string | null) {
  const p = (nome ?? '?').trim().split(/\s+/);
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}

export const atraso = (dias: number) => (dias <= 0 ? 'em dia' : dias === 1 ? '1 dia de atraso' : `${dias} dias de atraso`);

export const mesNome = (mes: string) => {
  const m = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const n = m[Number(mes.slice(5, 7)) - 1];
  return `${n[0].toUpperCase()}${n.slice(1)} de ${mes.slice(0, 4)}`;
};
export const mesAtual = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
export const hojeISO = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
export const somarMes = (mes: string, n: number) => {
  const d = new Date(`${mes}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
export const horas = (min: number) => `${Math.floor((min ?? 0) / 60)}h${String((min ?? 0) % 60).padStart(2, '0')}`;
export const dataHora = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
export const diaSemana = (iso: string) => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(iso + 'T12:00:00Z').getUTCDay()];

/** Endereço público (portal do cliente): no ar fica em clientes.wideic.com. */
export const linkPortal = (caminho: string) => location.origin.replace('//hub.', '//clientes.') + caminho;
