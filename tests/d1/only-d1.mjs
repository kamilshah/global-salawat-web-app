// What only D1's own engine can show (#129). Run by `npm run test:d1`, not by `npm test`. Synthetic data only.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { localDatabase } from '../../src/db/local.mjs';
import { createDeletion } from '../../src/deletion/steps.mjs';
import { JOURNAL_MIGRATIONS, MIGRATIONS, dump } from '../db/lib/database.mjs';
import { drift } from '../submissions/lib/oracle.mjs';
import { NOW, openDatabase, service } from '../submissions/lib/service.mjs';
import { TEST_VALUES } from '../submissions/lib/config.mjs';
import { migrate } from '../../src/db/migrate.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const right = (s) => assert.deepEqual(drift(s.sqlite, { now: NOW, retention: TEST_VALUES.KEY_RETENTION }), []);

test('these tests really run on D1: it refuses what D1 refuses and SQLite allows', async () => {
  const sqlite = openDatabase();
  assert.ok(sqlite.prepare('SELECT sqlite_version() AS v').get().v);
  await assert.rejects(localDatabase(sqlite).all('SELECT sqlite_version() AS v'), /not authorized/);
});

test('Cloudflare’s own tool applies every migration, and makes the same tables and triggers as ours', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'd1-migrations-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const config = join(dir, 'wrangler.json');
  const databases = [['MAIN', 'migrations', MIGRATIONS], ['JOURNAL', 'migrations/journal', JOURNAL_MIGRATIONS]];
  writeFileSync(config, JSON.stringify({ name: 'test', compatibility_date: '2026-12-01', d1_databases: databases.map(([name, folder]) => ({ binding: name, database_name: name, database_id: name, migrations_dir: join(ROOT, folder) })) }));
  const schema = (db) => db.prepare("SELECT type, name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT IN ('schema_migrations', 'd1_migrations') AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY type, name").all().map((r) => ({ ...r, sql: r.sql.replace(/\s+/g, ' ') }));
  for (const [name, , migrations] of databases) {
    const state = join(dir, name);
    execFileSync(process.execPath, [join(ROOT, 'tools/deploy/node_modules/wrangler/bin/wrangler.js'), 'd1', 'migrations', 'apply', name, '--local', '--persist-to', state, '--config', config], { env: { ...process.env, CI: 'true' }, stdio: 'pipe' });
    const [file] = readdirSync(state, { recursive: true }).filter((f) => f.includes('D1') && f.endsWith('.sqlite') && !f.endsWith('metadata.sqlite'));
    const copy = join(dir, `${name}.sqlite`);
    execFileSync(process.execPath, ['--no-warnings', '-e', `new (require('node:sqlite').DatabaseSync)(process.argv[1]).prepare('VACUUM INTO ?').run(process.argv[2])`, join(state, file), copy]);
    const theirs = new DatabaseSync(copy);
    const ours = new DatabaseSync(':memory:');
    migrate(ours, migrations);
    assert.deepEqual(schema(theirs), schema(ours), name);
    assert.deepEqual(theirs.prepare('SELECT name FROM d1_migrations ORDER BY id').all().map((r) => r.name), migrations.map((m) => m.name));
  }
});

test('the same count sent 20 times at once is stored once, and so is the same correction', async () => {
  const s = service();
  const twenty = async (send) => (await Promise.all(Array.from({ length: 20 }, send))).map((r) => r.status);
  const once = (statuses, name) => { assert.ok(statuses.every((c) => [200, 201, 503].includes(c)), `${name}: ${statuses}`); assert.equal(statuses.filter((c) => c === 201).length, 1, `${name}: ${statuses}`); };
  once(await twenty(() => s.send(1)), 'count');
  const id = dump(s.sqlite).ledger[0].public_id;
  once(await twenty(() => s.correct(2, id, 2)), 'correction');
  assert.deepEqual([(await s.send(1)).status, (await s.correct(2, id, 2)).status], [200, 200]);
  assert.deepEqual(dump(s.sqlite).ledger.map((r) => r.units), [3, -2]);
  right(s);
});

test('counts that are sent while the account is being deleted are stored and deleted, or refused with the reason', async () => {
  const seen = {};
  for (let round = 0; round < 10; round += 1) {
    // The deletion starts when some counts are on their way to be saved. The others have been looked at already, and are saved after it.
    let saving = 0;
    let begun;
    const s = service({ wrap: (db) => ({ ...db, batch: async (statements) => {
      saving += 1;
      if (saving > 2 + (round % 5)) await (begun ??= deletion.begin('acct-1'));
      return db.batch(statements);
    } }) });
    const journal = new DatabaseSync(':memory:');
    migrate(journal, JOURNAL_MIGRATIONS);
    const deletion = createDeletion({ db: localDatabase(s.sqlite), journal: localDatabase(journal), clock: () => NOW, log: () => {}, rows: 2 });
    await s.send(99, { account: 'acct-2' });
    const answers = await Promise.all(Array.from({ length: 12 }, (_, i) => s.send(i + 1)));
    for (const { status, body } of answers) seen[body.code ?? status] = (seen[body.code ?? status] ?? 0) + 1;
    assert.equal(await deletion.goOn('acct-1'), 'DELETED');
    assert.deepEqual(dump(s.sqlite).ledger.map((r) => r.account_id), ['acct-2']);
    assert.equal(dump(s.sqlite).global_counter[0].gross_added_units, 3 * (1 + answers.filter((a) => a.status === 201).length)); // what was accepted stays in the shared total
    right(s);
  }
  assert.deepEqual(Object.keys(seen).filter((k) => !['201', 'ACCOUNT_DELETING', 'STORAGE_TRANSIENT', 'UNAUTHENTICATED'].includes(k)), [], JSON.stringify(seen));
  assert.ok(seen[201] && seen.ACCOUNT_DELETING, JSON.stringify(seen));
});

test('a database whose file is locked for a moment, as when the engine closes it, is waited for', async (t) => {
  const first = new DatabaseSync('locked for a moment');
  const path = first.location();
  first.close();
  const holder = new Worker(`const { workerData, parentPort } = require('node:worker_threads');
    const db = new (require('node:sqlite').DatabaseSync)(workerData);
    db.exec('BEGIN IMMEDIATE');
    parentPort.postMessage('held');
    setTimeout(() => db.close(), 300);`, { eval: true, execArgv: [], workerData: path });
  t.after(() => holder.terminate());
  await once(holder, 'message');
  const db = new DatabaseSync('locked for a moment');
  t.after(() => db.close());
  db.exec('CREATE TABLE later (n)');
  assert.equal(db.prepare('PRAGMA busy_timeout').get().timeout, 0);
});
