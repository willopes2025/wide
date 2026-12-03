import { q, q1, registrar } from '../db/conexao';
import { ConfigGithub, lerConfig } from './config';
import { avisarWide } from './notificar';

/** Endereço que o Hub confere: o informado, ou https://<subdomínio> (sem caminho). */
export function enderecoStatus(p: { url_status?: string | null; subdominio?: string | null }) {
  if (p.url_status) return p.url_status;
  const s = (p.subdominio ?? '').trim();
  if (!s) return null;
  return /^https?:\/\//.test(s) ? s : `https://${s}`;
}

/** "willopes2025/catalogo" ou URL do GitHub → owner/repo. */
export function repoGithub(r?: string | null) {
  const m = (r ?? '').match(/(?:github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\s|$|\/)/);
  return m ? `${m[1]}/${m[2]}` : null;
}

export async function conferirProjeto(id: string) {
  const p = await q1('select * from projetos where id=$1', [id]);
  if (!p) return null;
  const url = enderecoStatus(p);
  const antes = p.monitor ?? {};
  let monitor: Record<string, unknown> = { em: new Date().toISOString(), url };
  if (url) {
    const t0 = Date.now();
    try {
      const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(12_000), headers: { 'user-agent': 'HubWide-Monitor/1.0' } });
      const ms = Date.now() - t0;
      let versao: string | null = null;
      if ((r.headers.get('content-type') ?? '').includes('json')) {
        const j = await r.json().catch(() => null);
        versao = j?.versao ?? j?.version ?? j?.sistema ?? null;
      }
      monitor = { ...monitor, online: r.status < 500, codigo: r.status, ms, versao };
    } catch (e) {
      monitor = { ...monitor, online: false, codigo: null, ms: null, erro: (e as Error).message.slice(0, 120) };
    }
    monitor.desde = antes.online === monitor.online && antes.desde ? antes.desde : monitor.em;
    if (antes.online === true && monitor.online === false) await avisarWide(`⚠️ ${p.nome} fora do ar`, `${url}\n${monitor.erro ?? `HTTP ${monitor.codigo}`}`);
    if (antes.online === false && monitor.online === true) await avisarWide(`✅ ${p.nome} voltou`, url);
    if (antes.online !== undefined && antes.online !== monitor.online) await registrar(p.cliente_id, 'implantacao', `${p.nome} ${monitor.online ? 'voltou ao ar' : 'ficou fora do ar'}`, { tipo: 'projetos', id });
  }

  let github = p.github ?? {};
  const repo = repoGithub(p.repositorio);
  const cfg = await lerConfig<ConfigGithub>('github');
  if (repo && cfg.token) {
    const ramo = (p.repositorio ?? '').match(/branch[:\s]+([\w./-]+)/i)?.[1];
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/commits?per_page=1${ramo ? `&sha=${encodeURIComponent(ramo)}` : ''}`, {
        headers: { authorization: `Bearer ${cfg.token}`, accept: 'application/vnd.github+json', 'user-agent': 'HubWide' },
        signal: AbortSignal.timeout(12_000),
      });
      if (r.ok) {
        const [c] = await r.json();
        github = c ? { sha: c.sha.slice(0, 7), mensagem: String(c.commit.message).split('\n')[0].slice(0, 140), autor: c.commit.author?.name, em: c.commit.author?.date, url: c.html_url, repo, branch: ramo ?? null } : { repo, erro: 'sem commits' };
      } else github = { ...github, repo, erro: `GitHub HTTP ${r.status}` };
    } catch (e) {
      github = { ...github, repo, erro: (e as Error).message.slice(0, 120) };
    }
  }
  await q('update projetos set monitor=$2, github=$3 where id=$1', [id, JSON.stringify(monitor), JSON.stringify(github)]);
  return { monitor, github };
}

export async function conferirTodos() {
  const ps = await q(`select id from projetos where monitorar and status not in ('cancelado') and (subdominio is not null or url_status is not null or repositorio is not null)`);
  for (const p of ps) await conferirProjeto(p.id).catch(() => null);
}
