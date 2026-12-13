import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Download, FileAudio, FileVideo, Link2, Loader2, Search, Trash2, Upload, X, MonitorPlay as Youtube } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Cabecalho, Carregando, EtiquetaCliente, useClientes } from '../componentes/base';
import { useAviso } from '../componentes/ui';
import { dataHora } from '../formato';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type L = Record<string, any>;

const SIT: Record<string, { t: string; c: string }> = {
  fila: { t: 'Na fila', c: 'bg-papel text-apoio' },
  andamento: { t: 'Transcrevendo…', c: 'bg-[#E8F0FE] text-[#2563EB]' },
  feita: { t: 'Pronta', c: 'bg-ok-claro text-ok' },
  falhou: { t: 'Falhou', c: 'bg-wide-claro text-wide-escuro' },
};
const VIDEO = /\.(mp4|m4v|mov|mkv|avi|wmv|webm|mpe?g|ts|3gp)$/i;
const tempo = (s?: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');

export function Transcricoes() {
  const qc = useQueryClient();
  const avisar = useAviso();
  const clientes = useClientes();
  const config = useQuery({ queryKey: ['config'], queryFn: () => api<L>('/config') });
  const [busca, setBusca] = useState('');
  const [cliente, setCliente] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const lista = useQuery({
    queryKey: ['transcricoes'],
    queryFn: () => api<L[]>('/transcricoes'),
    refetchInterval: (q) => ((q.state.data ?? []).some((t) => t.status === 'fila' || t.status === 'andamento') ? 3000 : false),
  });
  const semChave = config.data && !config.data.transcricao?.chave;

  const enviar = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (!arr.length) return;
    const fd = new FormData();
    arr.forEach((f) => fd.append('arquivos', f));
    if (cliente) fd.append('cliente_id', cliente);
    setEnviando(true);
    try {
      await api('/transcricoes', { body: fd });
      avisar(`${arr.length} arquivo(s) na fila. O texto aparece aqui quando terminar.`);
      qc.invalidateQueries({ queryKey: ['transcricoes'] });
    } catch (e) {
      avisar((e as Error).message, 'erro');
    } finally {
      setEnviando(false);
      if (input.current) input.current.value = '';
    }
  };

  const [links, setLinks] = useState('');
  const enviarLinks = async () => {
    setEnviando(true);
    try {
      const r = await api<{ ids: string[] }>('/transcricoes/links', { body: { links, cliente_id: cliente || null } });
      avisar(`${r.ids.length} vídeo(s) na fila. O servidor baixa o som e transcreve.`);
      setLinks('');
      qc.invalidateQueries({ queryKey: ['transcricoes'] });
    } catch (e) {
      avisar((e as Error).message, 'erro');
    } finally {
      setEnviando(false);
    }
  };

  const itens = (lista.data ?? []).filter((t) => !busca || `${t.titulo} ${t.arquivo} ${t.previa ?? ''} ${t.cliente_nome ?? ''}`.toLowerCase().includes(busca.toLowerCase()));

  return (
    <div>
      <Cabecalho titulo="Transcrever áudios e vídeos" sub="Envie áudios, vídeos ou links do YouTube (WhatsApp, ligações, reuniões, Reels, aulas). Do vídeo só o som é usado. O texto fica guardado aqui; o arquivo não." />
      {semChave && (
        <div className="mb-4 rounded-bloco bg-alerta-claro px-4 py-3 text-[13.5px] text-alerta">
          Falta a chave de transcrição. Cole a da OpenAI ou do ElevenLabs em <Link className="font-semibold underline" to="/configuracoes">Configurações › Transcrição</Link>.
        </div>
      )}

      <div
        onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => { e.preventDefault(); setArrastando(false); enviar(e.dataTransfer.files); }}
        className={`grid place-items-center rounded-bloco border-2 border-dashed p-8 text-center transition ${arrastando ? 'border-wide bg-wide-claro' : 'border-linha bg-white'}`}
      >
        {enviando ? <Loader2 className="animate-spin text-wide" size={30} /> : <Upload className="text-suave" size={30} />}
        <p className="mt-2 text-[15px] font-semibold">{enviando ? 'Enviando… (vídeo grande pode levar alguns minutos)' : 'Arraste os áudios ou vídeos aqui'}</p>
        <p className="text-[13px] text-apoio">ou escolha no computador. Vários de uma vez. Áudio: OGG/OPUS do WhatsApp, MP3, M4A, WAV, AMR. Vídeo: MP4, MOV (iPhone), MKV, WEBM, AVI. Até 4 GB cada.</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <select className="rounded-lg border border-linha bg-white px-2 py-2 text-[13px]" value={cliente} onChange={(e) => setCliente(e.target.value)}>
            <option value="">Sem cliente</option>
            {(clientes.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <button className="btn-principal" disabled={enviando} onClick={() => input.current?.click()}><FileAudio size={15} /> Escolher arquivos</button>
          <input ref={input} type="file" multiple hidden accept="audio/*,video/*,.opus,.ogg,.oga,.amr,.m4a,.aac,.wav,.mp3,.flac,.wma,.webm,.3gp,.mp4,.m4v,.mov,.mkv,.avi,.wmv,.mpeg,.mpg,.ts" onChange={(e) => e.target.files && enviar(e.target.files)} />
        </div>
      </div>

      <div className="mt-3 rounded-bloco border border-linha bg-white p-4">
        <div className="flex items-center gap-2 text-[14px] font-semibold"><Youtube size={17} className="text-wide" /> Link do YouTube</div>
        <p className="text-[12.5px] text-apoio">Cole o link do vídeo (ou vários, um por linha). O servidor baixa só o som e transcreve; o título do vídeo vira o nome.</p>
        <div className="mt-2 flex flex-wrap items-start gap-2">
          <textarea className="campo min-h-[44px] flex-1 py-2" rows={links.includes('\n') ? 3 : 1} placeholder="https://www.youtube.com/watch?v=..." value={links} onChange={(e) => setLinks(e.target.value)} />
          <button className="btn-principal" disabled={enviando || !/https?:\/\//.test(links)} onClick={enviarLinks}><Link2 size={15} /> Transcrever</button>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-2">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-suave" />
          <input className="campo pl-9" placeholder="Buscar no título ou no texto" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
      </div>

      <div className="mt-3">
        {lista.isLoading ? <Carregando /> : !itens.length ? (
          <p className="py-8 text-center text-[13.5px] text-apoio">Nenhuma transcrição ainda.</p>
        ) : (
          <div className="bloco divide-y divide-linha">
            {itens.map((t) => (
              <button key={t.id} onClick={() => t.status === 'feita' && setAberta(t.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-papel/60">
                {/^https?:\/\//.test(t.arquivo) ? <Youtube size={18} className="mt-0.5 shrink-0 text-suave" /> : VIDEO.test(t.arquivo) ? <FileVideo size={18} className="mt-0.5 shrink-0 text-suave" /> : <FileAudio size={18} className="mt-0.5 shrink-0 text-suave" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[14px] font-medium">{t.titulo || t.arquivo}</span>
                    {t.cliente_nome && <EtiquetaCliente nome={t.cliente_nome} cor={t.cliente_cor} />}
                  </div>
                  <div className="truncate text-[12.5px] text-apoio">{t.status === 'falhou' ? t.erro : t.status === 'andamento' && /^https?:\/\//.test(t.arquivo) && !t.previa ? 'Baixando o som do vídeo e transcrevendo…' : t.previa || t.arquivo}</div>
                  <div className="text-[11.5px] text-suave">{dataHora(t.criado_em)}{t.segundos ? ` · ${tempo(t.segundos)}` : ''}</div>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${SIT[t.status]?.c}`}>{SIT[t.status]?.t}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {aberta && <Detalhe id={aberta} fechar={() => setAberta(null)} />}
    </div>
  );
}

function Detalhe({ id, fechar }: { id: string; fechar: () => void }) {
  const qc = useQueryClient();
  const avisar = useAviso();
  const q = useQuery({ queryKey: ['transcricao', id], queryFn: () => api<L>(`/transcricoes/${id}`) });
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [copiado, setCopiado] = useState(false);
  useEffect(() => { if (q.data) { setTitulo(q.data.titulo ?? ''); setTexto(q.data.texto ?? ''); } }, [q.data]);
  const mudou = q.data && (titulo !== (q.data.titulo ?? '') || texto !== (q.data.texto ?? ''));
  const salvar = async () => {
    await api(`/transcricoes/${id}`, { method: 'PATCH', body: { titulo, texto } });
    qc.invalidateQueries({ queryKey: ['transcricoes'] });
    qc.invalidateQueries({ queryKey: ['transcricao', id] });
    avisar('Salvo.');
  };
  const baixar = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: 'text/plain;charset=utf-8' }));
    a.download = `${(titulo || 'transcricao').replace(/[^\p{L}\p{N} _.-]/gu, '').trim() || 'transcricao'}.txt`;
    a.click();
  };
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={fechar}>
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-linha p-4">
          <input className="campo flex-1 text-[15px] font-semibold" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          <button className="btn-fantasma p-2" onClick={fechar}><X size={18} /></button>
        </div>
        {!q.data ? <Carregando /> : (
          <>
            <div className="px-4 pt-2 text-[12px] text-suave">{q.data.arquivo} · {dataHora(q.data.criado_em)}{q.data.segundos ? ` · ${tempo(q.data.segundos)}` : ''}{q.data.provedor ? ` · ${q.data.provedor === 'elevenlabs' ? 'ElevenLabs' : 'OpenAI'}` : ''}</div>
            <textarea className="m-4 flex-1 resize-none rounded-xl border border-linha p-3 text-[14.5px] leading-relaxed outline-none focus:border-tinta/40" value={texto} onChange={(e) => setTexto(e.target.value)} />
            <div className="flex flex-wrap items-center gap-2 border-t border-linha p-4">
              <button className="btn-principal" onClick={async () => { await navigator.clipboard.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 1500); }}>{copiado ? <Check size={15} /> : <Copy size={15} />} {copiado ? 'Copiado' : 'Copiar texto'}</button>
              <button className="btn-leve" onClick={baixar}><Download size={15} /> Baixar .txt</button>
              {mudou && <button className="btn-leve" onClick={salvar}>Salvar alterações</button>}
              <span className="flex-1" />
              <button className="btn-fantasma text-wide" onClick={async () => { if (!confirm('Apagar esta transcrição?')) return; await api(`/transcricoes/${id}`, { method: 'DELETE' }); qc.invalidateQueries({ queryKey: ['transcricoes'] }); fechar(); }}><Trash2 size={15} /> Apagar</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
