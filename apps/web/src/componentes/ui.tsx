import { X } from 'lucide-react';
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { iniciais } from '../formato';

export function Ponto({ cor, tamanho = 10 }: { cor: string; tamanho?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ background: cor, width: tamanho, height: tamanho }} />;
}

/** Etiqueta da empresa: a cor dela marca tudo o que é dela. */
export function EtiquetaEmpresa({ nome, cor }: { nome: string; cor: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] font-medium" style={{ background: cor + '14', color: escurecer(cor) }}>
      <Ponto cor={cor} tamanho={7} />
      <span className="truncate">{nome}</span>
    </span>
  );
}

export function Avatar({ nome, cor = '#1B1B21', tamanho = 36 }: { nome?: string | null; cor?: string; tamanho?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full font-display font-semibold text-white"
      style={{ background: cor, width: tamanho, height: tamanho, fontSize: tamanho * 0.38 }}
    >
      {iniciais(nome)}
    </span>
  );
}

export function escurecer(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(v * 0.62).toString(16).padStart(2, '0');
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

export function Modal({ titulo, aberto, fechar, children, largura = 520 }: { titulo: string; aberto: boolean; fechar: () => void; children: ReactNode; largura?: number }) {
  useEffect(() => {
    if (!aberto) return;
    const f = (e: KeyboardEvent) => e.key === 'Escape' && fechar();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [aberto, fechar]);
  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-tinta/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div role="dialog" aria-label={titulo} className="bloco max-h-[90vh] w-full overflow-y-auto p-6" style={{ maxWidth: largura }}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="text-xl font-semibold">{titulo}</h2>
          <button className="btn-fantasma -mr-2 -mt-1 px-2" onClick={fechar} aria-label="Fechar"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Vazio({ titulo, texto, acao }: { titulo: string; texto?: string; acao?: ReactNode }) {
  return (
    <div className="grid place-items-center px-6 py-14 text-center">
      <div className="max-w-sm">
        <p className="font-display text-lg font-medium">{titulo}</p>
        {texto && <p className="mt-1.5 text-apoio">{texto}</p>}
        {acao && <div className="mt-5">{acao}</div>}
      </div>
    </div>
  );
}

export function Campo({ rotulo, children, ajuda }: { rotulo: string; children: ReactNode; ajuda?: string }) {
  return (
    <label className="block">
      <span className="rotulo">{rotulo}</span>
      {children}
      {ajuda && <span className="mt-1 block text-[12.5px] text-suave">{ajuda}</span>}
    </label>
  );
}

// ---------------------------------------------------------------- avisos

type Aviso = { id: number; texto: string; tipo: 'ok' | 'erro' };
const AvisoCtx = createContext<(texto: string, tipo?: 'ok' | 'erro') => void>(() => {});
export const useAviso = () => useContext(AvisoCtx);

export function ProvedorAvisos({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<Aviso[]>([]);
  const avisar = useCallback((texto: string, tipo: 'ok' | 'erro' = 'ok') => {
    const id = Date.now() + Math.random();
    setLista((l) => [...l, { id, texto, tipo }]);
    setTimeout(() => setLista((l) => l.filter((a) => a.id !== id)), tipo === 'erro' ? 7000 : 3500);
  }, []);
  return (
    <AvisoCtx.Provider value={avisar}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[60] flex w-[min(380px,90vw)] flex-col gap-2" aria-live="polite">
        {lista.map((a) => (
          <div key={a.id} className={`pointer-events-auto rounded-xl px-4 py-3 text-sm shadow-bloco ${a.tipo === 'erro' ? 'bg-wide text-white' : 'bg-tinta text-white'}`}>
            {a.texto}
          </div>
        ))}
      </div>
    </AvisoCtx.Provider>
  );
}
