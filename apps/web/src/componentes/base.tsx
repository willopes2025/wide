import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { ReactNode, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { data as fData, reais } from '../formato';
import { cor, opcoes, rotulo } from '../rotulos';
import { Modal, useAviso } from './ui';

/** Etiqueta colorida de status. */
export function Selo({ grupo, v, pequeno }: { grupo: string; v?: string | null; pequeno?: boolean }) {
  if (!v) return null;
  const c = cor(grupo, v);
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full font-medium ${pequeno ? 'px-2 py-0.5 text-[11.5px]' : 'px-2.5 py-0.5 text-[12.5px]'}`} style={{ background: c + '16', color: c }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      {rotulo(grupo, v)}
    </span>
  );
}

export function EtiquetaCliente({ nome, cor: c }: { nome?: string | null; cor?: string | null }) {
  if (!nome) return <span className="text-suave">—</span>;
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 text-[13px]">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c ?? '#9A9AA3' }} />
      <span className="truncate">{nome}</span>
    </span>
  );
}

export function Carregando({ texto = 'Carregando…' }: { texto?: string }) {
  return (
    <div className="flex items-center gap-2 p-8 text-apoio">
      <Loader2 className="animate-spin" size={16} /> {texto}
    </div>
  );
}

export function Cabecalho({ titulo, sub, acoes }: { titulo: string; sub?: ReactNode; acoes?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[28px] font-semibold leading-tight">{titulo}</h1>
        {sub && <p className="mt-1 text-apoio">{sub}</p>}
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </div>
  );
}

export function Abas<T extends string>({ abas, ativa, mudar }: { abas: { v: T; t: string; n?: number }[]; ativa: T; mudar: (v: T) => void }) {
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b border-linha rolagem">
      {abas.map((a) => (
        <button key={a.v} onClick={() => mudar(a.v)} className={`-mb-px whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[14px] transition ${ativa === a.v ? 'border-wide font-semibold text-tinta' : 'border-transparent text-apoio hover:text-tinta'}`}>
          {a.t}
          {!!a.n && <span className="ml-1.5 rounded-full bg-wide px-1.5 text-[11px] font-semibold text-white">{a.n}</span>}
        </button>
      ))}
    </div>
  );
}

export function Numero({ rotulo: r, valor, sub, destaque }: { rotulo: string; valor: ReactNode; sub?: ReactNode; destaque?: 'ruim' | 'bom' }) {
  return (
    <div className="bloco p-4">
      <div className="text-[13px] text-apoio">{r}</div>
      <div className={`valor mt-1 text-[22px] font-semibold ${destaque === 'ruim' ? 'text-wide' : destaque === 'bom' ? 'text-ok' : ''}`}>{valor}</div>
      {sub && <div className="mt-0.5 text-[12.5px] text-suave">{sub}</div>}
    </div>
  );
}

// ----------------------------------------------------------------------------- formulário genérico

export type TipoCampo = 'texto' | 'area' | 'num' | 'reais' | 'data' | 'dataHora' | 'bool' | 'opcoes' | 'cliente' | 'cor' | 'lista' | 'email' | 'tel' | 'minutos';
export interface CampoDef {
  k: string;
  r: string;
  tipo?: TipoCampo;
  grupo?: string; // para opcoes vindas de rotulos
  opcoes?: { v: string; t: string }[];
  largo?: boolean;
  ajuda?: string;
  obrigatorio?: boolean;
  se?: (v: Record<string, any>) => boolean; // eslint-disable-line @typescript-eslint/no-explicit-any
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dados = Record<string, any>;

export function useClientes() {
  return useQuery({ queryKey: ['r', 'clientes'], queryFn: () => api<Dados[]>('/r/clientes'), staleTime: 30_000 });
}

export function CampoEntrada({ c, valor, mudar }: { c: CampoDef; valor: any; mudar: (v: any) => void }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const clientes = useClientes();
  const t = c.tipo ?? 'texto';
  if (t === 'area') return <textarea className="campo min-h-[96px]" value={valor ?? ''} onChange={(e) => mudar(e.target.value)} required={c.obrigatorio} />;
  if (t === 'bool')
    return (
      <label className="flex h-[42px] items-center gap-2.5">
        <input type="checkbox" className="h-4 w-4 accent-wide" checked={!!valor} onChange={(e) => mudar(e.target.checked)} />
        <span className="text-[14px]">{valor ? 'Sim' : 'Não'}</span>
      </label>
    );
  if (t === 'opcoes')
    return (
      <select className="campo" value={valor ?? ''} onChange={(e) => mudar(e.target.value || null)} required={c.obrigatorio}>
        {!c.obrigatorio && <option value="">—</option>}
        {(c.opcoes ?? opcoes(c.grupo!)).map((o) => (
          <option key={o.v} value={o.v}>{o.t}</option>
        ))}
      </select>
    );
  if (t === 'cliente')
    return (
      <select className="campo" value={valor ?? ''} onChange={(e) => mudar(e.target.value || null)} required={c.obrigatorio}>
        <option value="">{c.obrigatorio ? 'Escolha…' : '— (geral)'}</option>
        {(clientes.data ?? []).map((o) => (
          <option key={o.id} value={o.id}>{o.nome}</option>
        ))}
      </select>
    );
  if (t === 'reais')
    return (
      <div className="relative">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-suave">R$</span>
        <input
          className="campo valor pl-10"
          inputMode="decimal"
          defaultValue={valor != null ? (valor / 100).toFixed(2).replace('.', ',') : ''}
          onChange={(e) => {
            const s = e.target.value.replace(/\./g, '').replace(',', '.');
            mudar(s.trim() === '' ? null : Math.round(Number(s) * 100));
          }}
        />
      </div>
    );
  if (t === 'minutos') return <input className="campo valor" type="number" min={1} value={valor ?? ''} onChange={(e) => mudar(e.target.value ? Number(e.target.value) : null)} />;
  if (t === 'num') return <input className="campo valor" type="number" value={valor ?? ''} onChange={(e) => mudar(e.target.value === '' ? null : Number(e.target.value))} required={c.obrigatorio} />;
  if (t === 'data') return <input className="campo" type="date" value={valor ? String(valor).slice(0, 10) : ''} onChange={(e) => mudar(e.target.value || null)} required={c.obrigatorio} />;
  if (t === 'dataHora')
    return <input className="campo" type="datetime-local" value={valor ? new Date(new Date(valor).getTime() - 3 * 3600_000).toISOString().slice(0, 16) : ''} onChange={(e) => mudar(e.target.value ? new Date(e.target.value + ':00-03:00').toISOString() : null)} />;
  if (t === 'cor')
    return (
      <div className="flex items-center gap-2">
        <input type="color" className="h-[42px] w-14 cursor-pointer rounded-xl border border-linha bg-white p-1" value={valor || '#D0121B'} onChange={(e) => mudar(e.target.value)} />
        <input className="campo valor" value={valor ?? ''} onChange={(e) => mudar(e.target.value)} />
      </div>
    );
  if (t === 'lista')
    return <textarea className="campo min-h-[80px]" placeholder="Um por linha" value={(Array.isArray(valor) ? valor : []).join('\n')} onChange={(e) => mudar(e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))} />;
  const secreto = /senha|token|chave|clientToken|atual|nova/i.test(c.k);
  return <input className="campo" autoComplete={secreto ? 'new-password' : undefined} type={secreto ? 'password' : t === 'email' ? 'email' : t === 'tel' ? 'tel' : 'text'} value={valor ?? ''} onChange={(e) => mudar(e.target.value)} required={c.obrigatorio} />;
}

export function Formulario({ campos, inicial, salvar, excluir, rotuloSalvar = 'Salvar', extra }: { campos: CampoDef[]; inicial: Dados; salvar: (d: Dados) => Promise<unknown>; excluir?: () => Promise<unknown>; rotuloSalvar?: string; extra?: (d: Dados, set: (k: string, v: unknown) => void) => ReactNode }) {
  const [d, setD] = useState<Dados>(inicial);
  const [ocupado, setOcupado] = useState(false);
  const avisar = useAviso();
  useEffect(() => setD(inicial), [inicial]);
  const set = (k: string, v: unknown) => setD((x) => ({ ...x, [k]: v }));
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setOcupado(true);
        try {
          const mudou: Dados = {};
          for (const c of campos) if (d[c.k] !== inicial[c.k]) mudou[c.k] = d[c.k];
          for (const k of Object.keys(d)) if (!campos.some((c) => c.k === k) && d[k] !== inicial[k]) mudou[k] = d[k];
          await salvar(inicial.id ? mudou : d);
        } catch (err) {
          avisar((err as Error).message, 'erro');
        } finally {
          setOcupado(false);
        }
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {campos.filter((c) => !c.se || c.se(d)).map((c) => (
          <label key={c.k} className={`block ${c.largo || c.tipo === 'area' || c.tipo === 'lista' ? 'sm:col-span-2' : ''}`}>
            <span className="rotulo">{c.r}{c.obrigatorio && <span className="text-wide"> *</span>}</span>
            <CampoEntrada c={c} valor={d[c.k]} mudar={(v) => set(c.k, v)} />
            {c.ajuda && <span className="mt-1 block text-[12.5px] text-suave">{c.ajuda}</span>}
          </label>
        ))}
      </div>
      {extra?.(d, set)}
      <div className="mt-6 flex items-center justify-between gap-2">
        {excluir ? (
          <button
            type="button"
            className="btn-fantasma text-wide"
            onClick={async () => {
              if (!confirm('Excluir mesmo? Não dá para desfazer.')) return;
              try {
                await excluir();
              } catch (err) {
                avisar((err as Error).message, 'erro');
              }
            }}
          >
            <Trash2 size={15} /> Excluir
          </button>
        ) : (
          <span />
        )}
        <button className="btn-principal" disabled={ocupado}>{ocupado ? 'Salvando…' : rotuloSalvar}</button>
      </div>
    </form>
  );
}

// ----------------------------------------------------------------------------- tabela + edição

export interface Coluna {
  r: string;
  v: (l: Dados) => ReactNode;
  alinhar?: 'direita';
  classe?: string;
}

export const col = {
  texto: (r: string, k: string, classe?: string): Coluna => ({ r, v: (l) => l[k] ?? '—', classe }),
  reais: (r: string, k: string): Coluna => ({ r, v: (l) => (l[k] != null ? <span className="valor">{reais(l[k])}</span> : '—'), alinhar: 'direita' }),
  data: (r: string, k: string): Coluna => ({ r, v: (l) => (l[k] ? fData(l[k]) : '—') }),
  selo: (r: string, k: string, grupo: string): Coluna => ({ r, v: (l) => <Selo grupo={grupo} v={l[k]} pequeno /> }),
  cliente: (): Coluna => ({ r: 'Cliente', v: (l) => <EtiquetaCliente nome={l.cliente_nome} cor={l.cliente_cor} /> }),
};

/** Lista de um recurso com filtro, busca e modal de edição. */
export function Crud({
  recurso, campos, colunas, filtros = {}, novoPadrao = {}, titulo, busca = true, acoesLinha, vazio, aoAbrir,
}: {
  recurso: string; campos: CampoDef[]; colunas: Coluna[]; filtros?: Record<string, string>; novoPadrao?: Dados; titulo: string; busca?: boolean;
  acoesLinha?: (l: Dados) => ReactNode; vazio?: string; aoAbrir?: (l: Dados) => void;
}) {
  const qc = useQueryClient();
  const [termo, setTermo] = useState('');
  const [editando, setEditando] = useState<Dados | null>(null);
  const params = useMemo(() => new URLSearchParams({ ...filtros, ...(termo ? { busca: termo } : {}) }).toString(), [filtros, termo]);
  const lista = useQuery({ queryKey: ['r', recurso, params], queryFn: () => api<Dados[]>(`/r/${recurso}?${params}`) });
  const recarregar = () => qc.invalidateQueries({ queryKey: ['r', recurso] });
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        {busca ? (
          <div className="relative w-full max-w-xs">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-suave" />
            <input className="campo py-2 pl-9" placeholder="Buscar…" value={termo} onChange={(e) => setTermo(e.target.value)} />
          </div>
        ) : (
          <span />
        )}
        <button className="btn-principal" onClick={() => setEditando({ ...filtros, ...novoPadrao })}>
          <Plus size={16} /> {titulo}
        </button>
      </div>
      <div className="bloco overflow-x-auto">
        {lista.isLoading ? (
          <Carregando />
        ) : !lista.data?.length ? (
          <div className="p-10 text-center text-apoio">{vazio ?? 'Nada por aqui ainda.'}</div>
        ) : (
          <table className="w-full text-[14px]">
            <thead>
              <tr className="border-b border-linha text-left text-[12.5px] text-apoio">
                {colunas.map((c) => (
                  <th key={c.r} className={`px-4 py-2.5 font-medium ${c.alinhar === 'direita' ? 'text-right' : ''}`}>{c.r}</th>
                ))}
                {acoesLinha && <th />}
              </tr>
            </thead>
            <tbody>
              {lista.data.map((l) => (
                <tr key={l.id} className="cursor-pointer border-b border-linha/70 last:border-0 hover:bg-papel" onClick={() => (aoAbrir ? aoAbrir(l) : setEditando(l))}>
                  {colunas.map((c) => (
                    <td key={c.r} className={`px-4 py-2.5 align-middle ${c.alinhar === 'direita' ? 'text-right' : ''} ${c.classe ?? ''}`}>{c.v(l)}</td>
                  ))}
                  {acoesLinha && (
                    <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                      {acoesLinha(l)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <EditarRegistro recurso={recurso} campos={campos} registro={editando} fechar={() => setEditando(null)} aoSalvar={recarregar} titulo={titulo} />
    </div>
  );
}

export function EditarRegistro({ recurso, campos, registro, fechar, aoSalvar, titulo, largura = 640, extra }: { recurso: string; campos: CampoDef[]; registro: Dados | null; fechar: () => void; aoSalvar?: (r: Dados) => void; titulo: string; largura?: number; extra?: (d: Dados, set: (k: string, v: unknown) => void) => ReactNode }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const salvar = useMutation({
    mutationFn: (d: Dados) => (registro?.id ? api(`/r/${recurso}/${registro.id}`, { method: 'PATCH', body: d }) : api(`/r/${recurso}`, { body: d })),
    onSuccess: (r) => {
      qc.invalidateQueries();
      avisar('Salvo.');
      aoSalvar?.(r);
      fechar();
    },
  });
  return (
    <Modal titulo={registro?.id ? 'Editar' : titulo} aberto={!!registro} fechar={fechar} largura={largura}>
      {registro && (
        <Formulario
          campos={campos}
          inicial={registro}
          extra={extra}
          salvar={(d) => salvar.mutateAsync(d)}
          excluir={
            registro.id
              ? async () => {
                  await api(`/r/${recurso}/${registro.id}`, { method: 'DELETE' });
                  qc.invalidateQueries();
                  avisar('Excluído.');
                  fechar();
                }
              : undefined
          }
        />
      )}
    </Modal>
  );
}

/** Botão que chama a API e mostra o resultado. */
export function BotaoAcao({ rotulo: r, caminho, corpo, confirmar, classe = 'btn-leve', icone, aoTerminar, ok, metodo }: { rotulo: string; caminho: string; corpo?: unknown; confirmar?: string; classe?: string; icone?: ReactNode; aoTerminar?: (r: any) => void; ok?: string; metodo?: string }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const qc = useQueryClient();
  const avisar = useAviso();
  const [ocupado, setOcupado] = useState(false);
  return (
    <button
      className={classe}
      disabled={ocupado}
      onClick={async (e) => {
        e.stopPropagation();
        if (confirmar && !confirm(confirmar)) return;
        setOcupado(true);
        try {
          const res = await api(caminho, { body: corpo ?? {}, method: metodo });
          qc.invalidateQueries();
          if (res && typeof res === 'object' && 'falhas' in res && Array.isArray(res.falhas) && res.falhas.length) avisar(`Feito, mas não consegui avisar: ${res.falhas.join('; ')}`, 'erro');
          else if (res && typeof res === 'object' && 'enviados' in res && res.enviados === 0) avisar('Feito. Nenhum aviso foi enviado: configure e-mail/WhatsApp ou cadastre os contatos do cliente.', 'erro');
          else avisar(ok ?? 'Feito.');
          aoTerminar?.(res);
        } catch (err) {
          avisar((err as Error).message, 'erro');
        } finally {
          setOcupado(false);
        }
      }}
    >
      {ocupado ? <Loader2 size={15} className="animate-spin" /> : icone}
      {r}
    </button>
  );
}

export function Copiar({ texto, rotulo: r = 'Copiar link' }: { texto: string; rotulo?: string }) {
  const avisar = useAviso();
  return (
    <button
      type="button"
      className="btn-leve"
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(texto).then(() => avisar('Copiado.'), () => prompt('Copie:', texto));
      }}
    >
      {r}
    </button>
  );
}
