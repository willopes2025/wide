import 'dotenv/config';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

/** Aplica as migrações em ordem. */
async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  await c.query('create table if not exists _migracoes (nome text primary key, em timestamptz not null default now())');
  const feitas = new Set((await c.query('select nome from _migracoes')).rows.map((r) => r.nome));
  const pasta = join(__dirname, 'migracoes');
  for (const nome of readdirSync(pasta).filter((f) => f.endsWith('.sql')).sort()) {
    if (feitas.has(nome)) continue;
    process.stdout.write(`migração ${nome}... `);
    await c.query('begin');
    try {
      await c.query(readFileSync(join(pasta, nome), 'utf8'));
      await c.query('insert into _migracoes(nome) values ($1)', [nome]);
      await c.query('commit');
      console.log('ok');
    } catch (e) {
      await c.query('rollback');
      throw e;
    }
  }
  await c.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
