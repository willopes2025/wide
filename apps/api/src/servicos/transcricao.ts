import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { q, q1 } from '../db/conexao';
import { ConfigTranscricao, lerConfig } from './config';

/**
 * Transcrição de áudios e vídeos (ogg/opus do WhatsApp, mp3, m4a, amr, wav, mp4, mov, mkv, webm…): do vídeo só o som é usado.
 * O ffmpeg converte para mp3 mono leve; a OpenAI (gpt-4o-mini-transcribe) ou o ElevenLabs (Scribe) escreve o texto.
 * O áudio é apagado depois; fica só o texto.
 */
export class ErroTranscricao extends Error {}

function rodar(cmd: string, args: string[]): Promise<string> {
  return new Promise((ok, falha) => {
    const p = spawn(cmd, args);
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', falha);
    p.on('close', (c) => {
      if (c === 0) return ok(err);
      if (/does not contain any stream|matches no streams|Output file is empty/i.test(err)) return falha(new ErroTranscricao('Este arquivo não tem som (vídeo sem faixa de áudio).'));
      falha(new ErroTranscricao(`Não consegui ler o arquivo (${err.split('\n').filter(Boolean).slice(-1)[0] ?? c}).`));
    });
  });
}

async function duracao(arquivo: string) {
  return new Promise<number>((ok) => {
    const p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', arquivo]);
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('close', () => ok(Math.round(Number(out.trim()) || 0)));
    p.on('error', () => ok(0));
  });
}

async function openai(cfg: ConfigTranscricao, mp3: Buffer) {
  const corpo = new FormData();
  corpo.append('file', new Blob([new Uint8Array(mp3)]), 'audio.mp3');
  corpo.append('model', cfg.modelo?.trim() || 'gpt-4o-mini-transcribe');
  corpo.append('language', 'pt');
  corpo.append('response_format', 'json');
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { authorization: `Bearer ${cfg.chave}` }, body: corpo, signal: AbortSignal.timeout(300_000) });
  const j = (await r.json().catch(() => ({}))) as { text?: string; error?: { message?: string } };
  if (!r.ok) {
    if (r.status === 401) throw new ErroTranscricao('A chave da OpenAI foi recusada. Confira em Configurações › Transcrição.');
    if (r.status === 429) throw new ErroTranscricao(/quota|billing/i.test(j.error?.message ?? '') ? 'A conta da OpenAI está sem créditos.' : 'A OpenAI está no limite agora. Tente de novo em um minuto.');
    throw new ErroTranscricao(`A OpenAI recusou o áudio: ${j.error?.message ?? r.status}`);
  }
  return (j.text ?? '').trim();
}

async function elevenlabs(cfg: ConfigTranscricao, mp3: Buffer) {
  const corpo = new FormData();
  corpo.append('file', new Blob([new Uint8Array(mp3)]), 'audio.mp3');
  corpo.append('model_id', cfg.modelo?.trim() || 'scribe_v1');
  corpo.append('language_code', 'por');
  corpo.append('diarize', cfg.separarFalantes ? 'true' : 'false');
  corpo.append('tag_audio_events', 'false');
  const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': cfg.chave! }, body: corpo, signal: AbortSignal.timeout(600_000) });
  const j = (await r.json().catch(() => ({}))) as { text?: string; words?: { text: string; type: string; speaker_id?: string }[]; detail?: { message?: string } | string };
  if (!r.ok) {
    const msg = typeof j.detail === 'string' ? j.detail : j.detail?.message;
    if (r.status === 401) throw new ErroTranscricao('A chave do ElevenLabs foi recusada. Confira em Configurações › Transcrição.');
    throw new ErroTranscricao(`O ElevenLabs recusou o áudio: ${msg ?? r.status}`);
  }
  if (!cfg.separarFalantes || !j.words?.length) return (j.text ?? '').trim();
  // Junta as palavras por falante: "Pessoa 1: ...".
  const nomes = new Map<string, string>();
  const linhas: { f: string; t: string }[] = [];
  for (const w of j.words) {
    if (w.type === 'audio_event') continue;
    const id = w.speaker_id ?? '?';
    if (!nomes.has(id)) nomes.set(id, `Pessoa ${nomes.size + 1}`);
    const f = nomes.get(id)!;
    const ult = linhas[linhas.length - 1];
    if (ult && ult.f === f) ult.t += w.text;
    else if (w.type === 'word') linhas.push({ f, t: w.text });
    else if (ult) ult.t += w.text;
  }
  return linhas.map((l) => `${l.f}: ${l.t.trim()}`).join('\n\n');
}

/** Transcreve o conteúdo de um arquivo. Devolve texto e duração (segundos). */
export async function transcreverArquivo(origem: Buffer | string, nome: string) {
  const cfg = await lerConfig<ConfigTranscricao>('transcricao');
  if (!cfg.chave && process.env.OPENAI_API_KEY) Object.assign(cfg, { provedor: 'openai', chave: process.env.OPENAI_API_KEY });
  if (!cfg.chave) throw new ErroTranscricao('Falta a chave de transcrição: cole a da OpenAI ou do ElevenLabs em Configurações › Transcrição.');
  const pasta = await mkdtemp(join(tmpdir(), 'transc-'));
  try {
    const ext = (nome.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6) || 'bin';
    let orig = join(pasta, `orig.${ext}`);
    if (typeof origem === 'string') orig = origem; // já está em disco (vídeos grandes)
    else await writeFile(orig, origem);
    const segundos = await duracao(orig);
    // mp3 mono 16 kHz 32 kbps ≈ 14 MB por hora. Na OpenAI (limite 25 MB) parte em pedaços de 20 min.
    const provedor = cfg.provedor === 'elevenlabs' ? 'elevenlabs' : 'openai';
    const comuns = ['-hide_banner', '-y', '-i', orig, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k'];
    if (provedor === 'openai' && segundos > 1500) await rodar('ffmpeg', [...comuns, '-f', 'segment', '-segment_time', '1200', join(pasta, 'parte%03d.mp3')]);
    else await rodar('ffmpeg', [...comuns, join(pasta, 'parte000.mp3')]);
    const partes = (await readdir(pasta)).filter((f) => f.startsWith('parte')).sort();
    const textos: string[] = [];
    for (const p of partes) {
      const mp3 = await readFile(join(pasta, p));
      textos.push(provedor === 'elevenlabs' ? await elevenlabs(cfg, mp3) : await openai(cfg, mp3));
    }
    return { texto: textos.filter(Boolean).join('\n\n') || '(áudio sem fala)', segundos, provedor };
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- fila (um por vez, em segundo plano)
type Item = { conteudo: Buffer | string; nome: string; link?: string };
const arquivos = new Map<string, Item>();

/** Baixa só o som de um vídeo do YouTube (ou outro site que o yt-dlp aceite). Devolve o arquivo e o título. */
/** Proxies de Configurações › Transcrição (um por linha; aceita "host:porta:usuario:senha" do Webshare). */
async function proxies() {
  const c = await lerConfig<ConfigTranscricao>('transcricao');
  return String(c.proxy ?? '').split(/[\s,]+/).map((l) => l.trim()).filter(Boolean).map((l) => {
    if (/^\w+:\/\//.test(l)) return l;
    const [h, p, u, s] = l.split(':');
    return u ? `http://${encodeURIComponent(u)}:${encodeURIComponent(s ?? '')}@${h}:${p}` : `http://${h}:${p}`;
  });
}

async function baixarLink(link: string, pasta: string) {
  const lista = (await proxies()).sort(() => Math.random() - 0.5);
  let ultimo: unknown;
  // Sem proxy: tenta direto. Com proxy: tenta até 3 diferentes.
  for (const px of lista.length ? lista.slice(0, 3) : [null]) {
    try {
      return await baixarLinkCom(link, pasta, px);
    } catch (e) {
      ultimo = e;
      if (!(e instanceof ErroTranscricao) || !/bloqueou|não conectou/.test(e.message)) throw e;
      for (const f of await readdir(pasta)) await rm(join(pasta, f), { force: true });
    }
  }
  throw lista.length && ultimo instanceof ErroTranscricao ? new ErroTranscricao(`${ultimo.message.replace(/ Tente de novo.*$/, '')} Tentei pelos proxies de Configurações e também foram bloqueados (proxies de data center costumam ser; os residenciais passam).`) : ultimo;
}

async function baixarLinkCom(link: string, pasta: string, proxy: string | null) {
  const base = [...(proxy ? ['--proxy', proxy] : []), '--no-playlist', '--no-warnings', '--js-runtimes', 'node', '--max-filesize', '2000M', '--socket-timeout', '30'];
  let titulo = link;
  try {
    titulo = (await saida('yt-dlp', [...base, '--skip-download', '--print', 'title', link])).trim().split('\n')[0] || link;
  } catch { /* segue sem título */ }
  try {
    await rodarBaixa('yt-dlp', [...base, '-f', 'bestaudio/best', '-o', join(pasta, 'midia.%(ext)s'), link]);
  } catch (e) {
    const m = (e as Error).message;
    if (/sign in to confirm|not a bot|429|too many requests/i.test(m)) throw new ErroTranscricao('O YouTube bloqueou o download a partir do servidor (pediu confirmação de "não sou robô"). Tente de novo mais tarde ou baixe o vídeo e envie o arquivo.');
    if (/private|members-only|age|login/i.test(m)) throw new ErroTranscricao('Esse vídeo é privado, só para membros ou com restrição de idade: baixe e envie o arquivo.');
    if (/unsupported url|not a valid url|is not a valid/i.test(m)) throw new ErroTranscricao('Não reconheci esse link de vídeo.');
    if (proxy && /proxy|tunnel|407|connection refused|timed out|unable to connect/i.test(m)) throw new ErroTranscricao('O proxy não conectou (confira o endereço, usuário e senha).');
    throw new ErroTranscricao(`Não consegui baixar o vídeo (${m.split('\n').filter(Boolean).slice(-1)[0]?.slice(0, 160)}).`);
  }
  const f = (await readdir(pasta)).find((x) => x.startsWith('midia.'));
  if (!f) throw new ErroTranscricao('O download do vídeo não gerou arquivo.');
  return { caminho: join(pasta, f), titulo: titulo.slice(0, 200) };
}

function saida(cmd: string, args: string[]): Promise<string> {
  return new Promise((ok, falha) => {
    const p = spawn(cmd, args);
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', falha);
    p.on('close', (c) => (c === 0 ? ok(out) : falha(new Error(err || `saiu com ${c}`))));
  });
}
const rodarBaixa = (cmd: string, args: string[]) => saida(cmd, args);

/** Mantém o yt-dlp em dia (o YouTube muda sempre). */
export function atualizarYtdlp() {
  const p = spawn('yt-dlp', ['-U']);
  p.on('error', () => undefined);
}
let rodando = false;

export async function enfileirar(lista: Item[], dados: { cliente_id?: string | null }) {
  const ids: string[] = [];
  for (const a of lista) {
    const r = await q1<{ id: string }>('insert into transcricoes (arquivo, titulo, cliente_id) values ($1,$2,$3) returning id', [a.nome, a.link ? a.nome : a.nome.replace(/\.[^.]+$/, ''), dados.cliente_id ?? null]);
    arquivos.set(r.id, a);
    ids.push(r.id);
  }
  void processar();
  return ids;
}

async function processar() {
  if (rodando) return;
  rodando = true;
  try {
    for (;;) {
      const prox = [...arquivos.keys()][0];
      if (!prox) break;
      const a = arquivos.get(prox)!;
      await q(`update transcricoes set status='andamento', erro=null where id=$1`, [prox]);
      let pastaLink: string | null = null;
      try {
        if (a.link) {
          pastaLink = await mkdtemp(join(tmpdir(), 'link-'));
          const b = await baixarLink(a.link, pastaLink);
          await q(`update transcricoes set titulo=$2 where id=$1 and (titulo is null or titulo=arquivo)`, [prox, b.titulo]);
          a.conteudo = b.caminho;
          a.nome = b.caminho;
        }
        const r = await transcreverArquivo(a.conteudo, a.nome);
        await q(`update transcricoes set status='feita', texto=$2, segundos=$3, provedor=$4, feita_em=now() where id=$1`, [prox, r.texto, r.segundos, r.provedor]);
      } catch (e) {
        const msg = e instanceof ErroTranscricao ? e.message : `Não deu para transcrever (${(e as Error).message}).`;
        await q(`update transcricoes set status='falhou', erro=$2 where id=$1`, [prox, msg.slice(0, 400)]);
      }
      if (typeof a.conteudo === 'string' && a.conteudo) await rm(a.conteudo, { force: true }).catch(() => undefined);
      if (pastaLink) await rm(pastaLink, { recursive: true, force: true }).catch(() => undefined);
      arquivos.delete(prox);
    }
  } finally {
    rodando = false;
  }
}

/** Ao reiniciar o servidor, o que estava na fila perdeu o arquivo. */
export async function limparPresas() {
  await q(`update transcricoes set status='falhou', erro='O servidor reiniciou antes de transcrever. Envie o arquivo de novo.' where status in ('fila','andamento')`);
}
