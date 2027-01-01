// D1's own engine on this machine (wrangler's local mode, nothing online), with empty databases ready to be handed out.
// What this can't show: Cloudflare's network, its limits, and how long anything takes there.
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as sqlite from 'node:sqlite';
import test from 'node:test';
import { d1Database } from '../../../src/db/d1.mjs';

export { StorageBusyError } from '../../../src/db/local.mjs';

// wrangler asks Cloudflare for an example of a visitor, and reports its use, unless told not to.
Object.assign(process.env, { CLOUDFLARE_CF_FETCH_ENABLED: 'false', WRANGLER_SEND_METRICS: 'false' });
const { getPlatformProxy } = createRequire(new URL('../../../tools/deploy/package.json', import.meta.url))('wrangler');
const HOW_MANY = Number(process.env.D1_DATABASES ?? 300);
const dir = mkdtempSync(join(tmpdir(), 'd1-'));
const configPath = join(dir, 'wrangler.json');
const names = Array.from({ length: HOW_MANY }, (_, i) => `DB${i}`);
writeFileSync(configPath, JSON.stringify({ name: 'test', compatibility_date: '2026-12-01', d1_databases: names.map((binding) => ({ binding, database_name: binding, database_id: binding })) }));
const proxy = await getPlatformProxy({ configPath, persist: { path: join(dir, 'state') } });
test.after(async () => { await proxy.dispose(); rmSync(dir, { recursive: true, force: true }); });

// Each database says its own name in its file, as wrangler chooses the names of the files.
const free = [];
for (const name of names) await proxy.env[name].exec(`CREATE TABLE is_${name} (n)`);
for (const file of readdirSync(join(dir, 'state'), { recursive: true }).filter((f) => f.includes('D1') && f.endsWith('.sqlite') && !f.endsWith('metadata.sqlite'))) {
  const path = join(dir, 'state', file);
  const db = new sqlite.DatabaseSync(path);
  const [{ name }] = db.prepare("SELECT name FROM sqlite_schema WHERE name LIKE 'is\\_DB%' ESCAPE '\\'").all();
  db.exec(`DROP TABLE ${name}`);
  db.close();
  free.push({ path, d1: proxy.env[name.slice(3)] });
}

/** What a restore gives: the tables, rows, indexes and triggers of the file at `from`, in the empty database `to`. */
function copy(from, to) {
  const source = new sqlite.DatabaseSync(from);
  const all = source.prepare("SELECT type, name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY type <> 'table'").all();
  source.close();
  to.prepare('ATTACH ? AS source').run(from);
  for (const { type, sql } of all) if (type === 'table') to.exec(sql);
  for (const { type, name } of all) if (type === 'table') to.exec(`INSERT INTO main.${name} SELECT * FROM source.${name}`);
  to.exec('DETACH source');
  for (const { type, sql } of all) if (type !== 'table') to.exec(sql);
}

const places = new Map(); // the path that a test names -> its database
const engines = new WeakMap();

export class DatabaseSync extends sqlite.DatabaseSync {
  constructor(path) {
    const place = places.get(path) ?? free.pop();
    if (!place) throw new Error('no database left: raise D1_DATABASES');
    const restore = !places.has(path) && existsSync(path);
    if (path !== ':memory:') places.set(path, place);
    super(place.path);
    // The engine closes a database that it hasn't used for ten seconds, and locks the file for that moment. Wait until it has: from
    // then on this connection is open too, and the engine's closing locks nothing. Then the setting is as node:sqlite gives it.
    this.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE; COMMIT; PRAGMA busy_timeout = 0');
    engines.set(this, place.d1);
    if (restore) copy(path, this);
  }
}

/** D1's own binding of a database that a test has open. */
export const bindingOf = (db) => engines.get(db);
export const localDatabase = (db) => d1Database(bindingOf(db));
