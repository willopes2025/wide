import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot, Check, CheckCheck, Copy, CornerUpLeft, Download, FileText, Lock, MessageSquareText, Mic, MoreVertical, Paperclip, Pin, PinOff,
  Plus, Send, Smile, Sparkles, Trash2, X, Zap, History, Upload,
} from 'lucide-react';
import { ClipboardEvent, DragEvent, KeyboardEvent, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { hora, telefone } from '../formato';
import type { Mensagem } from '../tiposChat';
import { useEu } from '../tiposChat';
import { Campo, Modal, useAviso } from './ui';

export const EMOJIS = ['😀', '😁', '😂', '😊', '😍', '🙏', '👍', '👏', '🙌', '💪', '🤝', '✅', '❤️', '🎉', '😉', '🤔', '😅', '😢', '😮', '👋', '📌', '📎', '💰', '📅', '⏰', '📄', '🧾', '✔️', '❗', '⚠️'];
const REACOES = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

// ------------------------------------------------------------------ texto com a formatação do WhatsApp

/** *negrito*, _itálico_, ~riscado~, `mono` e links clicáveis, como no WhatsApp. */
export function TextoWhats({ texto }: { texto: string }) {
  const partes = useMemo(() => {
    const out: ReactNode[] = [];
    const re = /(https?:\/\/[^\s]+)|\*([^*\n]+)\*|_([^_\n]+)_|~([^~\n]+)~|`([^`\n]+)`/g;
    let ult = 0;
    let m: RegExpExecArray | null;
    let k = 0;
    while ((m = re.exec(texto))) {
      if (m.index > ult) out.push(texto.slice(ult, m.index));
      if (m[1]) out.push(<a key={k++} href={m[1]} target="_blank" rel="noreferrer" className="underline decoration-1 underline-offset-2 [overflow-wrap:anywhere]">{m[1]}</a>);
      else if (m[2]) out.push(<strong key={k++} className="font-semibold">{m[2]}</strong>);
      else if (m[3]) out.push(<em key={k++}>{m[3]}</em>);
      else if (m[4]) out.push(<s key={k++}>{m[4]}</s>);
      else if (m[5]) out.push(<code key={k++} className="rounded bg-black/10 px-1 font-mono text-[0.92em]">{m[5]}</code>);
      ult = re.lastIndex;
    }
    if (ult < texto.length) out.push(texto.slice(ult));
    return out;
  }, [texto]);
  return <>{partes}</>;
}

// ------------------------------------------------------------------ separador de dia

export function rotuloDia(iso: string) {
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === hoje.toDateString()) return 'Hoje';
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  if (Date.now() - d.getTime() < 6 * 86_400_000) return d.toLocaleDateString('pt-BR', { weekday: 'long' });
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

// ------------------------------------------------------------------ bolha

const ROTULO_TIPO: Record<string, string> = { imagem: 'Foto', audio: 'Áudio', video: 'Vídeo', documento: 'Documento' };

function Ticks({ status }: { status: string }) {
  if (status === 'erro') return <span className="text-[#ff9ea2]">não enviada</span>;
  if (status === 'lida') return <CheckCheck size={15} className="text-[#53bdeb]" aria-label="Lida" />;
  if (status === 'entregue') return <CheckCheck size={15} aria-label="Entregue" />;
  if (status === 'enviada') return <Check size={15} aria-label="Enviada" />;
  return null;
}

function Midia({ m, saida }: { m: Mensagem; saida: boolean }) {
  if (!m.midiaUrl) return null;
  if (m.tipo === 'imagem')
    return (
      <a href={m.midiaUrl} target="_blank" rel="noreferrer" className="-mx-1.5 -mt-0.5 mb-1 block overflow-hidden rounded-xl">
        <img src={m.midiaUrl} alt={m.texto ?? 'Foto'} className="max-h-[320px] w-full min-w-[180px] object-cover" loading="lazy" />
      </a>
    );
  if (m.tipo === 'audio') return (
    <div>
      <audio controls preload="none" src={m.midiaUrl} className="my-1 h-10 w-[260px] max-w-full" />
      {m.transcricao && <div className="max-w-[260px] text-[12.5px] italic opacity-80">“{m.transcricao}”</div>}
    </div>
  );
  if (m.tipo === 'video') return <video controls preload="metadata" src={m.midiaUrl} className="-mx-1.5 mb-1 max-h-[320px] w-[calc(100%+12px)] rounded-xl bg-black" />;
  return (
    <a href={m.midiaUrl} target="_blank" rel="noreferrer" download={m.midiaNome ?? undefined} className={`mb-1 flex items-center gap-2.5 rounded-xl px-3 py-2.5 ${saida ? 'bg-white/10 hover:bg-white/15' : 'bg-papel hover:bg-linha/60'}`}>
      <FileText size={22} className="shrink-0 opacity-80" />
      <span className="min-w-0 flex-1 truncate text-[13.5px]">{m.midiaNome ?? 'Documento'}</span>
      <Download size={16} className="shrink-0 opacity-70" />
    </a>
  );
}

export function Bolha({ m, nomeContato, podeAgir, citar, reagir, apagar, avisar }: {
  m: Mensagem; nomeContato: string; podeAgir: boolean;
  citar: (m: Mensagem) => void; reagir: (m: Mensagem, emoji: string) => void; apagar: (m: Mensagem) => void; avisar: (t: string) => void;
}) {
  const [reagindo, setReagindo] = useState(false);
  const saida = m.direcao === 'saida';
  const minhaReacao = m.reacoes?.find((r) => r.de === 'equipe')?.emoji;
  const podeApagar = saida && !m.apagada && Date.now() - new Date(m.criadoEm).getTime() < 48 * 3600_000;

  if (m.direcao === 'nota')
    return (
      <div id={`msg-${m.id}`} className="group mx-auto flex max-w-[85%] items-start gap-2 rounded-xl border border-alerta/25 bg-alerta-claro px-3.5 py-2 text-[13.5px] text-alerta">
        <Lock size={13} className="mt-1 shrink-0" />
        <div className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
          <span className="font-medium">{m.autor ? `${m.autor.split(' ')[0]} (nota)` : 'Nota interna'}:</span> <TextoWhats texto={m.texto ?? ''} />
          <span className="ml-2 text-[11.5px] opacity-70">{hora(m.criadoEm)}</span>
        </div>
      </div>
    );

  return (
    <div id={`msg-${m.id}`} className={`group flex items-end gap-1 ${saida ? 'justify-end' : 'justify-start'}`}>
      {saida && podeAgir && !m.apagada && <AcoesMsg m={m} lado="esq" {...{ citar, setReagindo, reagindo, apagar, podeApagar, avisar }} />}
      <div className="relative max-w-[75%]">
        <div
          className={`whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl px-3 py-2 text-[14.5px] leading-snug shadow-sm ${
            saida ? 'rounded-br-md bg-tinta text-white' : 'rounded-bl-md border border-linha bg-white'
          } ${m.status === 'erro' ? 'ring-2 ring-wide' : ''}`}
        >
          {m.porAgente && <div className="mb-0.5 flex items-center gap-1 text-[11.5px] text-white/60"><Bot size={12} /> Agente IA</div>}
          {saida && m.autor && !m.porAgente && <div className="mb-0.5 text-[11.5px] text-white/55">{m.autor.split(' ')[0]}</div>}
          {!saida && m.autor && <div className="mb-0.5 text-[12px] font-semibold text-wide">{m.autor}</div>}
          {m.citada && (
            <button
              type="button"
              onClick={() => document.getElementById(`msg-${m.citada!.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}
              className={`mb-1.5 block w-full rounded-lg border-l-4 px-2.5 py-1.5 text-left text-[13px] ${saida ? 'border-white/60 bg-white/10' : 'border-wide/60 bg-papel'}`}
              title="Ir para a mensagem respondida"
            >
              <div className={`text-[12px] font-medium ${saida ? 'text-white/80' : 'text-wide'}`}>{m.citada.direcao === 'entrada' ? nomeContato : 'Você'}</div>
              <div className="line-clamp-2 opacity-80">{m.citada.texto || ROTULO_TIPO[m.citada.tipo] || 'Mensagem'}</div>
            </button>
          )}
          {m.apagada ? (
            <span className="italic opacity-60">🚫 Mensagem apagada</span>
          ) : (
            <>
              <Midia m={m} saida={saida} />
              {m.texto ? <TextoWhats texto={m.texto} /> : !m.midiaUrl ? <span className="italic opacity-70">[{ROTULO_TIPO[m.tipo] ?? m.tipo}]</span> : null}
            </>
          )}
          <div className={`mt-0.5 flex items-center justify-end gap-1 text-[11px] ${saida ? 'text-white/55' : 'text-suave'}`}>
            {m.importada && <span title="Importada do histórico">importada ·</span>}
            {hora(m.criadoEm)}
            {saida && <Ticks status={m.status} />}
          </div>
        </div>
        {m.status === 'erro' && m.erro && <div className="mt-0.5 max-w-full text-right text-[12px] text-wide">{m.erro}</div>}
        {!!m.reacoes?.length && !m.apagada && (
          <div className={`absolute -bottom-3 flex gap-0.5 rounded-full border border-linha bg-white px-1.5 py-0.5 text-[13px] shadow-sm ${saida ? 'right-3' : 'left-3'}`}>
            {m.reacoes.map((r) => <span key={r.de} title={r.de === 'equipe' ? 'Reação de vocês' : `Reação de ${nomeContato}`}>{r.emoji}</span>)}
          </div>
        )}
        {reagindo && (
          <div className={`absolute -top-11 z-10 flex gap-1 rounded-full border border-linha bg-white px-2 py-1 shadow-lg ${saida ? 'right-0' : 'left-0'}`} role="menu">
            {REACOES.map((e) => (
              <button key={e} role="menuitem" className={`rounded-full px-1 text-[20px] transition hover:scale-125 ${minhaReacao === e ? 'bg-papel' : ''}`} onClick={() => { reagir(m, minhaReacao === e ? '' : e); setReagindo(false); }}>{e}</button>
            ))}
            <button className="px-1 text-suave" aria-label="Fechar" onClick={() => setReagindo(false)}><X size={14} /></button>
          </div>
        )}
      </div>
      {!saida && podeAgir && !m.apagada && <AcoesMsg m={m} lado="dir" {...{ citar, setReagindo, reagindo, apagar, podeApagar: false, avisar }} />}
    </div>
  );
}

function AcoesMsg({ m, citar, setReagindo, reagindo, apagar, podeApagar, avisar }: {
  m: Mensagem; lado: 'esq' | 'dir'; citar: (m: Mensagem) => void; setReagindo: (v: boolean) => void; reagindo: boolean; apagar: (m: Mensagem) => void; podeApagar: boolean; avisar: (t: string) => void;
}) {
  const b = 'grid h-7 w-7 place-items-center rounded-full text-suave hover:bg-white hover:text-tinta hover:shadow-sm';
  return (
    <div className={`mb-1 flex shrink-0 gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100 ${reagindo ? 'opacity-100' : ''}`}>
      <button className={b} title="Responder citando" aria-label="Responder citando" onClick={() => citar(m)}><CornerUpLeft size={15} /></button>
      <button className={b} title="Reagir" aria-label="Reagir" onClick={() => setReagindo(!reagindo)}><Smile size={15} /></button>
      {m.texto && <button className={b} title="Copiar o texto" aria-label="Copiar o texto" onClick={() => navigator.clipboard?.writeText(m.texto!).then(() => avisar('Texto copiado.'))}><Copy size={14} /></button>}
      {podeApagar && <button className={b} title="Apagar para todos" aria-label="Apagar para todos" onClick={() => window.confirm('Apagar esta mensagem para todos? A pessoa também deixa de ver.') && apagar(m)}><Trash2 size={14} /></button>}
    </div>
  );
}

// ------------------------------------------------------------------ caixa de mensagem

interface Resposta { id: string; atalho: string; texto: string; empresaId: string | null }

export function Compositor({ conversaId, empresaId, bloqueado, aviso, aoEnviar, citando, limparCitacao, nomeContato }: {
  conversaId: string; empresaId: string; bloqueado: boolean; aviso?: ReactNode; aoEnviar: () => void;
  citando: Mensagem | null; limparCitacao: () => void; nomeContato: string;
}) {
  const avisar = useAviso();
  const qc = useQueryClient();
  const eu = useEu();
  const [texto, setTexto] = useState('');
  const [nota, setNota] = useState(false);
  const [assinar, setAssinar] = useState(() => localStorage.getItem('hub.assinar') === '1');
  const [painel, setPainel] = useState<null | 'emoji' | 'respostas'>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [gravando, setGravando] = useState<{ rec: MediaRecorder; inicio: number } | null>(null);
  const [segundos, setSegundos] = useState(0);
  const pedacos = useRef<Blob[]>([]);
  const campo = useRef<HTMLTextAreaElement>(null);
  const seletor = useRef<HTMLInputElement>(null);

  useEffect(() => { try { localStorage.setItem('hub.assinar', assinar ? '1' : '0'); } catch { /* sem armazenamento */ } }, [assinar]);
  useEffect(() => { if (citando) campo.current?.focus(); }, [citando]);
  useEffect(() => {
    if (!gravando) return;
    const t = setInterval(() => setSegundos(Math.floor((Date.now() - gravando.inicio) / 1000)), 500);
    return () => clearInterval(t);
  }, [gravando]);
  useEffect(() => {
    const el = campo.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  }, [texto]);

  const respostas = useQuery({ queryKey: ['respostas', empresaId], queryFn: () => api<Resposta[]>(`/respostas-rapidas?empresaId=${empresaId}`) });
  const filtroBarra = texto.startsWith('/') && !texto.includes(' ') ? texto.slice(1).toLowerCase() : null;
  const sugestoes = (respostas.data ?? []).filter((r) => filtroBarra !== null && r.atalho.includes(filtroBarra)).slice(0, 6);

  const depois = () => { qc.invalidateQueries({ queryKey: ['conversa', conversaId] }); qc.invalidateQueries({ queryKey: ['conversas'] }); aoEnviar(); };
  const enviar = useMutation({
    mutationFn: () => api<Mensagem>(`/conversas/${conversaId}/mensagens`, { body: { texto, nota, citadaId: nota ? null : citando?.id ?? null, assinar: !nota && assinar } }),
    onSuccess: (m) => { setTexto(''); limparCitacao(); if (m.status === 'erro') avisar(m.erro ?? 'A mensagem não foi enviada.', 'erro'); depois(); },
    onError: (e) => avisar((e as Error).message, 'erro'),
  });
  const anexar = useMutation({
    mutationFn: ({ f, voz }: { f: File | Blob; voz?: boolean }) => {
      const fd = new FormData();
      fd.append('arquivo', f, f instanceof File ? f.name : 'audio.webm');
      if (texto.trim() && !voz) fd.append('legenda', texto.trim());
      if (citando) fd.append('citadaId', citando.id);
      if (voz) fd.append('voz', '1');
      return api<Mensagem>(`/conversas/${conversaId}/arquivo`, { body: fd });
    },
    onSuccess: (m, v) => { if (!v.voz) setTexto(''); setArquivo(null); limparCitacao(); if (m.status === 'erro') avisar(m.erro ?? 'Não foi enviado.', 'erro'); depois(); },
    onError: (e) => avisar((e as Error).message, 'erro'),
  });
  const sugerir = useMutation({
    mutationFn: () => api<{ texto: string }>(`/conversas/${conversaId}/sugerir`, { method: 'POST' }),
    onSuccess: (r) => { if (r.texto) { setTexto(r.texto); campo.current?.focus(); } else avisar('A IA não sugeriu nada desta vez.'); },
    onError: (e) => avisar((e as Error).message, 'erro'),
  });

  const mandar = () => {
    if (bloqueado && !nota) return;
    if (arquivo && !nota) return anexar.mutate({ f: arquivo });
    if (texto.trim()) enviar.mutate();
  };
  const tecla = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (sugestoes.length && (e.key === 'Tab' || e.key === 'Enter')) {
      e.preventDefault();
      setTexto(sugestoes[0].texto);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      mandar();
    }
    if (e.key === 'Escape') { limparCitacao(); setPainel(null); }
  };
  const inserir = (t: string) => {
    const el = campo.current;
    if (!el) return setTexto((x) => x + t);
    const [a, b] = [el.selectionStart ?? texto.length, el.selectionEnd ?? texto.length];
    setTexto(texto.slice(0, a) + t + texto.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + t.length, a + t.length); });
  };
  const colar = (e: ClipboardEvent) => {
    const f = Array.from(e.clipboardData.files)[0];
    if (f) { e.preventDefault(); setArquivo(f); }
  };
  const soltar = (e: DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f) setArquivo(f);
  };

  const gravar = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tipo = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
      const rec = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined);
      pedacos.current = [];
      rec.ondataavailable = (ev) => ev.data.size && pedacos.current.push(ev.data);
      rec.start();
      setSegundos(0);
      setGravando({ rec, inicio: Date.now() });
    } catch {
      avisar('Não consegui usar o microfone. Libere o acesso no navegador.', 'erro');
    }
  };
  const pararGravacao = (descartar: boolean) => {
    if (!gravando) return;
    const { rec } = gravando;
    rec.onstop = () => {
      rec.stream.getTracks().forEach((t) => t.stop());
      if (!descartar && pedacos.current.length) anexar.mutate({ f: new Blob(pedacos.current, { type: rec.mimeType || 'audio/webm' }), voz: true });
    };
    rec.stop();
    setGravando(null);
  };

  const ocupado = enviar.isPending || anexar.isPending;
  const btn = 'grid h-9 w-9 shrink-0 place-items-center rounded-full text-suave hover:bg-papel hover:text-tinta disabled:opacity-40';

  return (
    <div className="border-t border-linha bg-white px-4 pb-3 pt-2" onDragOver={(e) => e.preventDefault()} onDrop={soltar}>
      {aviso}
      {citando && !nota && (
        <div className="mb-2 flex items-start gap-2 rounded-xl border-l-4 border-wide/60 bg-papel px-3 py-2 text-[13px]">
          <CornerUpLeft size={14} className="mt-0.5 shrink-0 text-wide" />
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium text-wide">Respondendo {citando.direcao === 'entrada' ? nomeContato : 'você'}</div>
            <div className="truncate text-apoio">{citando.texto || ROTULO_TIPO[citando.tipo] || 'Mensagem'}</div>
          </div>
          <button className="text-suave hover:text-tinta" aria-label="Cancelar a resposta" onClick={limparCitacao}><X size={15} /></button>
        </div>
      )}
      {arquivo && (
        <div className="mb-2 flex items-center gap-3 rounded-xl bg-papel px-3 py-2 text-[13px]">
          {arquivo.type.startsWith('image/') ? <img src={URL.createObjectURL(arquivo)} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <FileText size={22} className="text-apoio" />}
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{arquivo.name}</div>
            <div className="text-apoio">{(arquivo.size / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB · o texto vai como legenda</div>
          </div>
          <button className="text-suave hover:text-tinta" aria-label="Tirar o arquivo" onClick={() => setArquivo(null)}><X size={16} /></button>
        </div>
      )}
      {sugestoes.length > 0 && (
        <div className="mb-2 overflow-hidden rounded-xl border border-linha bg-white shadow-sm">
          {sugestoes.map((r) => (
            <button key={r.id} className="flex w-full gap-2 px-3 py-2 text-left text-[13.5px] hover:bg-papel" onClick={() => { setTexto(r.texto); campo.current?.focus(); }}>
              <span className="shrink-0 font-medium text-wide">/{r.atalho}</span>
              <span className="truncate text-apoio">{r.texto}</span>
            </button>
          ))}
          <div className="border-t border-linha px-3 py-1 text-[11.5px] text-suave">Tab ou Enter para usar</div>
        </div>
      )}
      {painel === 'emoji' && (
        <div className="mb-2 flex flex-wrap gap-1 rounded-xl border border-linha bg-white p-2 shadow-sm" role="group" aria-label="Emojis">
          {EMOJIS.map((e) => <button key={e} className="rounded-lg px-1.5 py-0.5 text-[20px] hover:bg-papel" onClick={() => inserir(e)}>{e}</button>)}
        </div>
      )}
      {painel === 'respostas' && <PainelRespostas empresaId={empresaId} usar={(t) => { setTexto(t); setPainel(null); campo.current?.focus(); }} />}

      {gravando ? (
        <div className="flex items-center gap-3 rounded-2xl border border-wide/30 bg-wide/5 px-3 py-2">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-wide" />
          <span className="font-mono text-[14px]">{String(Math.floor(segundos / 60)).padStart(2, '0')}:{String(segundos % 60).padStart(2, '0')}</span>
          <span className="mr-auto text-[13px] text-apoio">Gravando áudio…</span>
          <button className="btn-fantasma px-3 py-1.5" onClick={() => pararGravacao(true)}><Trash2 size={15} /> Descartar</button>
          <button className="btn-principal px-3 py-1.5" onClick={() => pararGravacao(false)}><Send size={15} /> Enviar</button>
        </div>
      ) : (
        <div className={`flex items-end gap-1 rounded-2xl border px-1.5 py-1 focus-within:border-tinta/40 ${nota ? 'border-alerta/40 bg-alerta-claro/60' : 'border-linha'}`}>
          <button type="button" className={btn} title="Emojis" aria-label="Emojis" aria-expanded={painel === 'emoji'} onClick={() => setPainel(painel === 'emoji' ? null : 'emoji')}><Smile size={19} /></button>
          {!nota && <button type="button" className={btn} title="Anexar foto, vídeo ou documento" aria-label="Anexar arquivo" disabled={bloqueado} onClick={() => seletor.current?.click()}><Paperclip size={18} /></button>}
          <input ref={seletor} type="file" hidden onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); e.target.value = ''; }} />
          <textarea
            ref={campo}
            className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent px-1 py-2 text-[14.5px] outline-none placeholder:text-suave focus-visible:ring-0 focus-visible:ring-offset-0"
            rows={1}
            placeholder={nota ? 'Nota que só a equipe vê' : bloqueado ? 'Fora da janela de 24h: use um template' : 'Mensagem (digite / para respostas rápidas)'}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={tecla}
            onPaste={colar}
            disabled={bloqueado && !nota}
          />
          {!texto.trim() && !arquivo && !nota && typeof MediaRecorder !== 'undefined' ? (
            <button type="button" className="btn-principal h-9 w-9 shrink-0 rounded-full p-0" title="Gravar áudio" aria-label="Gravar áudio" disabled={bloqueado || ocupado} onClick={() => void gravar()}><Mic size={17} /></button>
          ) : (
            <button type="button" className="btn-principal h-9 w-9 shrink-0 rounded-full p-0" aria-label={nota ? 'Anotar' : 'Enviar'} disabled={ocupado || (!texto.trim() && !arquivo) || (bloqueado && !nota)} onClick={mandar}><Send size={16} /></button>
          )}
        </div>
      )}

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[12.5px] text-apoio">
        <label className="flex cursor-pointer items-center gap-1" title="Nota interna: só a equipe vê"><input type="checkbox" checked={nota} onChange={(e) => setNota(e.target.checked)} /> <Lock size={12} /> Nota interna</label>
        {!nota && <label className="flex cursor-pointer items-center gap-1" title={`A mensagem sai com "${eu.nome}:" em cima`}><input type="checkbox" checked={assinar} onChange={(e) => setAssinar(e.target.checked)} /> Assinar com meu nome</label>}
        {!nota && <button type="button" className="flex items-center gap-1 hover:text-tinta" onClick={() => setPainel(painel === 'respostas' ? null : 'respostas')}><Zap size={13} /> Respostas rápidas</button>}
        {!nota && <button type="button" className="flex items-center gap-1 hover:text-tinta disabled:opacity-50" disabled={sugerir.isPending || bloqueado} onClick={() => sugerir.mutate()} title="A IA escreve uma resposta para você revisar"><Sparkles size={13} /> {sugerir.isPending ? 'Pensando…' : 'Sugerir com IA'}</button>}
        {ocupado && <span className="ml-auto">Enviando…</span>}
      </div>
    </div>
  );
}

function PainelRespostas({ empresaId, usar }: { empresaId: string; usar: (t: string) => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const q = useQuery({ queryKey: ['respostas', empresaId], queryFn: () => api<Resposta[]>(`/respostas-rapidas?empresaId=${empresaId}`) });
  const [nova, setNova] = useState<{ atalho: string; texto: string; todas: boolean } | null>(null);
  const criar = useMutation({
    mutationFn: () => api('/respostas-rapidas', { body: { atalho: nova!.atalho, texto: nova!.texto, empresaId: nova!.todas ? null : empresaId } }),
    onSuccess: () => { setNova(null); qc.invalidateQueries({ queryKey: ['respostas'] }); avisar('Resposta rápida salva.'); },
    onError: (e) => avisar((e as Error).message, 'erro'),
  });
  const apagar = useMutation({
    mutationFn: (id: string) => api(`/respostas-rapidas/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['respostas'] }),
  });
  return (
    <div className="mb-2 max-h-72 overflow-y-auto rounded-xl border border-linha bg-white shadow-sm">
      {(q.data ?? []).map((r) => (
        <div key={r.id} className="group flex items-start gap-2 border-b border-linha/70 px-3 py-2 text-[13.5px] last:border-0 hover:bg-papel">
          <button className="min-w-0 flex-1 text-left" onClick={() => usar(r.texto)}>
            <span className="font-medium text-wide">/{r.atalho}</span>
            {!r.empresaId && <span className="ml-1.5 text-[11.5px] text-suave">todas as empresas</span>}
            <span className="line-clamp-2 block text-apoio">{r.texto}</span>
          </button>
          <button className="text-suave opacity-0 hover:text-wide group-hover:opacity-100" aria-label={`Apagar /${r.atalho}`} onClick={() => window.confirm(`Apagar a resposta /${r.atalho}?`) && apagar.mutate(r.id)}><Trash2 size={14} /></button>
        </div>
      ))}
      {!q.data?.length && !nova && <p className="px-3 py-3 text-[13px] text-apoio">Nenhuma resposta rápida ainda. Crie as que a equipe mais usa.</p>}
      {nova ? (
        <form className="space-y-2 border-t border-linha p-3" onSubmit={(e) => { e.preventDefault(); criar.mutate(); }}>
          <input className="campo py-2 text-[13.5px]" placeholder="Atalho, ex.: boleto" value={nova.atalho} onChange={(e) => setNova({ ...nova, atalho: e.target.value })} required maxLength={40} />
          <textarea className="campo min-h-[70px] text-[13.5px]" placeholder="Texto da resposta" value={nova.texto} onChange={(e) => setNova({ ...nova, texto: e.target.value })} required maxLength={4000} />
          <label className="flex items-center gap-2 text-[12.5px] text-apoio"><input type="checkbox" checked={nova.todas} onChange={(e) => setNova({ ...nova, todas: e.target.checked })} /> Usar em todas as empresas</label>
          <div className="flex gap-2"><button className="btn-principal px-3 py-1.5" disabled={criar.isPending}>Salvar</button><button type="button" className="btn-fantasma px-3 py-1.5" onClick={() => setNova(null)}>Cancelar</button></div>
        </form>
      ) : (
        <button className="flex w-full items-center gap-1.5 border-t border-linha px-3 py-2 text-[13px] text-apoio hover:text-tinta" onClick={() => setNova({ atalho: '', texto: '', todas: false })}><Plus size={14} /> Nova resposta rápida</button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ menu da conversa

export function MenuConversa({ id, nome, telefone: tel, fixada, mensagens, admin, aoExcluir, renomear, importar }: {
  id: string; nome: string; telefone: string; fixada: boolean; mensagens: Mensagem[]; admin: boolean; aoExcluir: () => void; renomear: () => void; importar?: () => void;
}) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const f = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAberto(false);
    document.addEventListener('mousedown', f);
    return () => document.removeEventListener('mousedown', f);
  }, [aberto]);
  const acao = useMutation({
    mutationFn: ({ rota, corpo, metodo }: { rota: string; corpo?: unknown; metodo?: string }) => api(`/conversas/${id}${rota}`, { method: metodo ?? 'POST', body: corpo }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ['conversas'] });
      qc.invalidateQueries({ queryKey: ['conversa', id] });
      if (v.metodo === 'DELETE') { avisar('Conversa excluída.'); aoExcluir(); }
    },
    onError: (e) => avisar((e as Error).message, 'erro'),
  });
  const exportar = () => {
    const linhas = mensagens.map((m) => {
      const d = new Date(m.criadoEm);
      const quem = m.direcao === 'entrada' ? nome : m.direcao === 'nota' ? `${m.autor ?? 'Equipe'} (nota)` : m.autor ?? 'Equipe';
      const corpo = m.apagada ? 'Mensagem apagada' : [m.midiaNome || (m.midiaUrl ? `[${ROTULO_TIPO[m.tipo] ?? 'arquivo'}]` : ''), m.texto ?? ''].filter(Boolean).join(' ');
      return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} - ${quem}: ${corpo}`;
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([linhas.join('\n')], { type: 'text/plain;charset=utf-8' }));
    a.download = `Conversa com ${nome}.txt`;
    a.click();
  };
  const item = 'flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[14px] hover:bg-papel';
  const fechar = (f: () => void) => () => { setAberto(false); f(); };
  return (
    <div className="relative" ref={ref}>
      <button className="grid h-9 w-9 place-items-center rounded-full text-apoio hover:bg-papel hover:text-tinta" aria-label="Mais opções da conversa" aria-expanded={aberto} onClick={() => setAberto(!aberto)}><MoreVertical size={19} /></button>
      {aberto && (
        <div className="absolute right-0 top-11 z-20 w-64 overflow-hidden rounded-2xl border border-linha bg-white py-1 shadow-xl" role="menu">
          <button role="menuitem" className={item} onClick={fechar(() => acao.mutate({ rota: '/fixar', corpo: { fixada: !fixada } }))}>{fixada ? <PinOff size={16} /> : <Pin size={16} />} {fixada ? 'Desafixar do topo' : 'Fixar no topo'}</button>
          <button role="menuitem" className={item} onClick={fechar(() => acao.mutate({ rota: '/nao-lida' }))}><MessageSquareText size={16} /> Marcar como não lida</button>
          <button role="menuitem" className={item} onClick={fechar(renomear)}><FileText size={16} /> Mudar o nome do contato</button>
          <button role="menuitem" className={item} onClick={fechar(() => navigator.clipboard?.writeText(tel).then(() => avisar('Telefone copiado.')))}><Copy size={16} /> Copiar o telefone</button>
          {importar && <button role="menuitem" className={item} onClick={fechar(importar)}><History size={16} /> Importar histórico do WhatsApp</button>}
          <button role="menuitem" className={item} onClick={fechar(exportar)}><Download size={16} /> Exportar a conversa (.txt)</button>
          {admin && (
            <button role="menuitem" className={`${item} text-wide`} onClick={fechar(() => window.confirm(`Excluir a conversa com ${nome}? As mensagens são apagadas do sistema e não voltam. O devedor e o card continuam.`) && acao.mutate({ rota: '', metodo: 'DELETE' }))}>
              <Trash2 size={16} /> Excluir a conversa
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ nova conversa

export function NovaConversa({ aberto, fechar, abrir }: { aberto: boolean; fechar: () => void; abrir: (id: string) => void }) {
  const avisar = useAviso();
  const qc = useQueryClient();
  const [f, setF] = useState({ telefone: '', nome: '' });
  useEffect(() => { if (aberto) setF({ telefone: '', nome: '' }); }, [aberto]);
  const criar = useMutation({
    mutationFn: () => api<{ id: string; nova: boolean }>('/conversas/nova', { body: f }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['conversas'] }); fechar(); abrir(r.id); if (!r.nova) avisar('Já existia conversa com este número: abri ela.'); },
    onError: (e) => avisar((e as Error).message, 'erro'),
  });
  return (
    <Modal titulo="Nova conversa" aberto={aberto} fechar={fechar}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); criar.mutate(); }}>
        <p className="text-[13.5px] text-apoio">Só o número basta. Se for de um cliente ou lead, a conversa liga sozinha; se for novo, vira lead no Comercial.</p>
        <Campo rotulo="Telefone com DDD">
          <input className="campo" inputMode="tel" autoFocus placeholder="(27) 99999-0000" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} required />
        </Campo>
        <Campo rotulo="Nome (opcional)">
          <input className="campo" value={f.nome} maxLength={120} onChange={(e) => setF({ ...f, nome: e.target.value })} />
        </Campo>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-leve" onClick={fechar}>Cancelar</button>
          <button className="btn-principal" disabled={criar.isPending || f.telefone.replace(/\D/g, '').length < 10}>{criar.isPending ? 'Abrindo…' : 'Abrir conversa'}</button>
        </div>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ importar histórico

/** Importa a conversa de um contato: do servidor do WhatsApp ou do arquivo exportado do celular. */
export function ImportarConversa({ aberto, fechar, abrir, inicial }: { aberto: boolean; fechar: () => void; abrir: (id: string) => void; inicial?: { telefone: string; nome?: string | null } }) {
  const avisar = useAviso();
  const qc = useQueryClient();
  const [f, setF] = useState({ telefone: '', nome: '' });
  const [modo, setModo] = useState<'servidor' | 'arquivo'>('servidor');
  const [arquivo, setArquivo] = useState<File | null>(null);
  useEffect(() => { if (aberto) { setF({ telefone: inicial?.telefone ?? '', nome: inicial?.nome ?? '' }); setArquivo(null); } }, [aberto, inicial?.telefone, inicial?.nome]);
  const ir = useMutation({
    mutationFn: async () => {
      if (modo === 'servidor') return api<{ conversaId: string; encontradas: number; importadas: number }>('/conversas/importar', { body: f });
      const fd = new FormData();
      fd.append('arquivo', arquivo!);
      fd.append('telefone', f.telefone);
      if (f.nome) fd.append('nome', f.nome);
      return api<{ conversaId: string; encontradas: number; importadas: number }>('/conversas/importar-arquivo', { body: fd });
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['conversas'] });
      qc.invalidateQueries({ queryKey: ['conversa', r.conversaId] });
      avisar(r.importadas ? `${r.importadas} mensagem(ns) importada(s)${r.encontradas > r.importadas ? ` (${r.encontradas - r.importadas} já estavam aqui)` : ''}.` : r.encontradas ? 'Todas as mensagens já estavam no chat.' : 'Não achei mensagens desse número no servidor. Tente pelo arquivo exportado.', r.encontradas ? 'ok' : 'erro');
      fechar();
      abrir(r.conversaId);
    },
    onError: (e) => avisar((e as Error).message, 'erro'),
  });
  const telOk = f.telefone.replace(/\D/g, '').length >= 10;
  return (
    <Modal titulo="Importar conversa do WhatsApp" aberto={aberto} fechar={fechar}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); ir.mutate(); }}>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-papel p-1 text-[13.5px]">
          {([['servidor', 'Do WhatsApp conectado'], ['arquivo', 'Do arquivo do celular']] as const).map(([v, t]) => (
            <button key={v} type="button" className={`rounded-lg px-3 py-1.5 ${modo === v ? 'bg-white font-medium shadow-sm' : 'text-apoio'}`} onClick={() => setModo(v)}>{t}</button>
          ))}
        </div>
        <p className="text-[13px] text-apoio">
          {modo === 'servidor'
            ? 'Traz as mensagens desse número que o servidor do WhatsApp já guardou (desde que o número foi conectado), com áudios e fotos.'
            : 'No celular, abra a conversa › ⋮ (ou o nome do contato no iPhone) › Mais › Exportar conversa. Envie o .txt ou o .zip aqui. Bom para conversas antigas.'}
        </p>
        <Campo rotulo="Telefone do contato com DDD">
          <input className="campo" inputMode="tel" placeholder="(27) 99999-0000" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} required />
        </Campo>
        <Campo rotulo="Nome (opcional)">
          <input className="campo" value={f.nome} maxLength={120} onChange={(e) => setF({ ...f, nome: e.target.value })} />
        </Campo>
        {modo === 'arquivo' && (
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-linha px-4 py-3 text-[13.5px] hover:border-tinta/30">
            <Upload size={16} className="text-suave" />
            <span className="flex-1 truncate">{arquivo ? arquivo.name : 'Escolher o arquivo exportado (.txt ou .zip)'}</span>
            <input type="file" hidden accept=".txt,.zip,text/plain,application/zip" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
          </label>
        )}
        <p className="text-[12px] text-suave">{ir.isPending ? 'Buscando e baixando áudios e fotos… conversas longas levam 1 a 2 minutos.' : 'As mensagens importadas não contam como não lidas e não viram tópicos no Suporte.'}</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-leve" onClick={fechar}>Cancelar</button>
          <button className="btn-principal" disabled={ir.isPending || !telOk || (modo === 'arquivo' && !arquivo)}>{ir.isPending ? 'Importando…' : 'Importar'}</button>
        </div>
      </form>
    </Modal>
  );
}
