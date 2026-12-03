import 'dotenv/config';
import { Pool, PoolClient } from 'pg';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Defina DATABASE_URL.');

export const pool = new Pool({ connectionString: url, max: 15 });
// datas "date" voltam como texto AAAA-MM-DD (sem fuso)
import { types } from 'pg';
types.setTypeParser(1082, (v) => v);
types.setTypeParser(20, (v) => Number(v));

export type Exec = Pick<PoolClient, 'query'>;

/** Linhas de uma consulta. */
export async function q<T = any>(texto: string, params: unknown[] = [], c: Exec = pool): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  return (await c.query(texto, params)).rows as T[];
}
/** Primeira linha (ou null). */
export async function q1<T = any>(texto: string, params: unknown[] = [], c: Exec = pool): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  return (((await c.query(texto, params)).rows[0]) ?? null) as T;
}

export async function transacao<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

/** Registra um fato na linha do tempo do cliente. */
export async function registrar(clienteId: string | null | undefined, tipo: string, texto: string, ref?: { tipo: string; id: string }, c: Exec = pool) {
  await c.query('insert into atividades (cliente_id, tipo, texto, ref_tipo, ref_id) values ($1,$2,$3,$4,$5)', [clienteId ?? null, tipo, texto, ref?.tipo ?? null, ref?.id ?? null]);
}
