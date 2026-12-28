// Removes one protection at a time, in a throwaway copy, and checks that the named test fails. Local SQLite, not Cloudflare D1.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/db', 'tests/deletion', 'tests/submissions', 'tests/synthetic'];
const DATABASE = 'tests/db/delete-account.test.mjs';
const STEPS = 'tests/deletion/steps.test.mjs';
const LEAVES = 'a ledger row leaves only';
const POOL = 'each row that leaves';
const TAKES_NOTHING = 'an account that is being deleted';
const FINAL = 'a deletion is never taken back';
const GOES = 'an account goes only once';
const JOURNAL = 'the journal holds';
const EVERYTHING = 'everything of the person goes';
const STOPPED = 'stopped before or after any write';

// [test file, changed file, [[what, text, replacement, start of the test that must fail]]]
const GROUPS = [
  [DATABASE, 'migrations/0006_delete_account.sql', [
    ['a known state', " CHECK (state IN ('ACTIVE', 'DELETING'))", '', FINAL],
    ['a known reason', " CHECK (deletion_reason = 'USER')", '', FINAL],
    ['a reason with the state', " CHECK ((state = 'DELETING') = (deletion_reason IS NOT NULL))", '', FINAL],
    ['a month is a month', "\n  CHECK (deletion_month IS strftime('%Y-%m', deletion_month || '-01'))", '', FINAL],
    ['a month with the state', " CHECK ((state = 'DELETING') = (deletion_month IS NOT NULL))", '', FINAL],
    ['no entry without a deletion', " CHECK (entry_stored = 0 OR state = 'DELETING')", '', FINAL],
    ['never back', "NEW.state <> 'DELETING' OR ", '', FINAL],
    ['one month', 'NEW.deletion_month <> OLD.deletion_month OR ', '', FINAL],
    ['an entry stays stored', ' OR NEW.entry_stored < OLD.entry_stored', '', FINAL],
    ['no more counts', "CREATE TRIGGER ledger_active_account BEFORE INSERT ON ledger\nWHEN EXISTS", 'CREATE TRIGGER ledger_active_account BEFORE INSERT ON ledger\nWHEN 0 AND EXISTS', TAKES_NOTHING],
    ['no more sessions', "CREATE TRIGGER sessions_active_account BEFORE INSERT ON sessions\nWHEN EXISTS", 'CREATE TRIGGER sessions_active_account BEFORE INSERT ON sessions\nWHEN 0 AND EXISTS', TAKES_NOTHING],
    ['the old rule is replaced, not lost', 'WHEN NOT EXISTS (SELECT 1 FROM accounts WHERE id = OLD.account_id AND entry_stored = 1) BEGIN', 'WHEN 0 BEGIN', LEAVES],
    ['only with an entry', 'id = OLD.account_id AND entry_stored = 1', "id = OLD.account_id AND state = 'DELETING'", LEAVES],
    ['only of that account', 'WHERE id = OLD.account_id AND entry_stored', 'WHERE entry_stored', LEAVES],
    ['a missing month', 'NOT EXISTS (SELECT 1 FROM month_totals WHERE attributed_month = OLD.attributed_month)', '0', 'a missing counter'],
    ['a missing account counter', '\n      OR NOT EXISTS (SELECT 1 FROM account_counters WHERE account_id = OLD.account_id)', '', 'a missing counter'],
    ['live units', 'live_units = live_units - OLD.units,', '', POOL],
    ['live rows', 'live_rows = live_rows - 1,', '', POOL],
    ['pool units', 'pool_units = pool_units + OLD.units,', '', POOL],
    ['pool rows', 'pool_rows = pool_rows + 1\n', 'pool_rows = pool_rows\n', POOL],
    ['only its month', '\n    WHERE attributed_month = OLD.attributed_month;', ';', POOL],
    ['the units of the account', ' folded_units = folded_units + OLD.units ', ' folded_units = folded_units ', POOL],
    ['only its account', 'folded_units + OLD.units WHERE account_id = OLD.account_id', 'folded_units + OLD.units', POOL],
    ['an account needs an entry to go', 'OLD.entry_stored = 0 OR EXISTS', 'EXISTS', 'an account without a row'],
    ['no row is left', ' OR EXISTS (SELECT 1 FROM ledger WHERE account_id = OLD.id)', '', GOES],
    ['a marker', 'INSERT INTO deleted_accounts (id, ref, deletion_month) VALUES (OLD.id, OLD.ref, OLD.deletion_month);', 'SELECT 1;', GOES],
  ]],
  [DATABASE, 'migrations/journal/0001_deletion_journal.sql', [
    ['a month only', " CHECK (deletion_month IS strftime('%Y-%m', deletion_month || '-01'))", '', JOURNAL],
    ['no change', 'BEFORE UPDATE ON deletion_entries BEGIN', 'BEFORE UPDATE ON deletion_entries WHEN 0 BEGIN', JOURNAL],
    ['no removal', 'BEFORE DELETE ON deletion_entries BEGIN', 'BEFORE DELETE ON deletion_entries WHEN 0 BEGIN', JOURNAL],
    ['no replacement', 'WHEN EXISTS (SELECT 1', 'WHEN 0 AND EXISTS (SELECT 1', JOURNAL],
  ]],
  [STEPS, 'src/deletion/steps.mjs', [
    ['signed out at once', "['DELETE FROM sessions WHERE account_id = ?', id],\n  ]);", ']);', EVERYTHING],
    ['only what was asked for', "if (account.state !== 'DELETING') return 'ACTIVE';", '', 'going on never deletes'],
    ['the month of the start', " AND state = 'ACTIVE'\"", '"', 'the month of the entry'],
    ['a repeated entry is no error', ' ON CONFLICT DO NOTHING', '', STOPPED],
    ['the journal is read back', "if (!entry) throw new Error('JOURNAL_ENTRY_MISSING');", '', 'an entry that the journal only seemed'],
    ['the journal comes first', "if (!account.entry_stored) {\n      await journal.batch", 'if (!account.entry_stored) {\n      await db.batch([[\'UPDATE accounts SET entry_stored = 1 WHERE id = ?\', id]]);\n      await journal.batch', 'without the journal'],
    ['corrections leave first', 'ORDER BY id DESC', 'ORDER BY id', STOPPED],
    ['every piece', 'while ((await db.all', 'if ((await db.all', EVERYTHING],
    ['a started sign-up', "      ['DELETE FROM started_sign_ups WHERE sub IN (SELECT sub FROM sign_in_identities WHERE account_id = ?)', id],\n", '', EVERYTHING],
    ['one does not hold up another', 'await goOn(id).then(tell, stopped);', 'await goOn(id).then(tell);', 'one deletion that can’t go on'],
    ['only fixed names in the log', '/^[A-Z_]+$/.test(reason) && ', '', 'without the journal'],
    ['a broken database is told', '.catch((error) => { stopped(error); return []; })', '', 'a database that can’t be read'],
    ['a number of rows', "if (!Number.isSafeInteger(rows) || rows < 1) throw", 'if (false) throw', 'it does not start without'],
  ]],
];

function failingTests(t, file, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'deletion-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  if (target) writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, TEST_MIGRATIONS_DIR, ...env } = process.env;
  return new Promise((resolve) => {
    execFile(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', file], { cwd: dir, env, timeout: 60_000 }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of deleting an account has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([file, target, list]) => list.map(([name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => {
  for (const file of [DATABASE, STEPS]) assert.deepEqual(await failingTests(t, file), []);
});
