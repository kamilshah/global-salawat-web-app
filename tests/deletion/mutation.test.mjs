// Removes one protection at a time, in a throwaway copy, and checks that the named test fails. Local SQLite, not Cloudflare D1.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/db', 'tests/deletion', 'tests/submissions', 'tests/signin', 'tests/synthetic'];
const DATABASE = 'tests/db/delete-account.test.mjs';
const STEPS = 'tests/deletion/steps.test.mjs';
const SERVER = 'tests/deletion/server.test.mjs';
const LEAVES = 'a ledger row leaves only';
const POOL = 'each row that leaves';
const TAKES_NOTHING = 'an account that is being deleted';
const FINAL = 'a deletion is never taken back';
const GOES = 'an account goes only once';
const JOURNAL = 'the journal holds';
const EVERYTHING = 'everything of the person goes';
const ONLY = 'only the person who is signed in';
const WHILE = 'while it can’t be finished';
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
    ['a repeated entry is no error', ' ON CONFLICT DO NOTHING', '', 'two at once'],
    ['the journal is read back', "if (!await find()) throw new Error('JOURNAL_ENTRY_MISSING');", '', 'an entry that the journal only seemed'],
    ['the journal comes first', "if (!account.entry_stored) {\n", 'if (!account.entry_stored) {\n      await db.batch([[\'UPDATE accounts SET entry_stored = 1 WHERE id = ?\', id]]);\n', 'without the journal'],
    ['corrections leave first', 'ORDER BY id DESC', 'ORDER BY id', STOPPED],
    ['every piece', 'while ((await db.all', 'if ((await db.all', EVERYTHING],
    ['a started sign-up', "      ['DELETE FROM started_sign_ups WHERE sub IN (SELECT sub FROM sign_in_identities WHERE account_id = ?)', id],\n", '', EVERYTHING],
    ['one does not hold up another', 'return outcome; }, stopped);', 'return outcome; });', 'one deletion that can’t go on'],
    ['only fixed names in the log', '/^[A-Z_]+$/.test(error.message) && ', '', 'without the journal'],
    ['a broken database is told', '.catch((error) => { stopped(error); return []; })', '', 'a database that can’t be read'],
    ['a number of rows', "if (!Number.isSafeInteger(rows) || rows < 1) throw", 'if (false) throw', 'it does not start without'],
  ]],
  [SERVER, 'src/deletion/steps.mjs', [
    ['deleted again only who is there', "      if (!(await db.all('SELECT 1 FROM accounts WHERE id = ?', id)).length) continue;\n", '', 'restored from'],
    ['deleted again with its own month', 'await begin(id, month);', 'await begin(id);', 'restored from'],
    ['deleted again or known', "await begin(id, month);\n      await goOn(id);", "await begin(id, month);\n      await tryToGoOn(id);", 'after a restore'],
    ['an entry of an earlier month is enough', 'if (!await find()) await journal', 'await journal', 'restored but not'],
    ['a device goes on with it', 'if (waiting) return tryToGoOn(waiting.id);', "if (waiting) return 'STOPPED';", WHILE],
    ['a device is told', "return gone ? 'DELETED' : null;", 'return null;', 'the other devices'],
  ]],
  [SERVER, 'src/signin/handler.mjs', [
    ['from the app only', "change('delete-account', async (request) => {", "respond('delete-account', log, async (request) => {", ONLY],
    ['only the named one', "need(session === null || names(request, session), 'UNAUTHENTICATED');", '', ONLY],
    ['done is said only when it is', "need(await deletion.tryToGoOn(id) === 'DELETED', 'ACCOUNT_DELETING');", 'await deletion.tryToGoOn(id);', WHILE],
    ['never into the account', "    if (known?.state === 'DELETING') {\n      await deletion.tryToGoOn(known.account_id);\n      throw new NotSignedIn('deleting');\n    }\n", '', 'signing in meanwhile'],
    ['a deletion just started', "fault.message === 'ACCOUNT_DELETING' ? new NotSignedIn('deleting') : fault", 'fault', 'a deletion that starts between'],
    ['every sign-in goes on with all', '    await deletion.goOnAll(); // also for everybody, and it stops nobody\'s sign-in\n', '', 'the next sign-in of anybody'],
    ['who asks who is signed in', 'const session = await findSession(request, now) ?? await refuseSignedOut(request);', "const session = await findSession(request, now); need(session, 'UNAUTHENTICATED');", 'the other devices'],
  ]],
  [SERVER, 'src/submissions/accept.mjs', [
    ['refused, and not a fault', "['ACCOUNT_DELETING', 'GROUP_NEEDS_OWNER'].includes(error?.message) ? error.message : ", '', 'a count or correction'],
    ['no reading', "  if (account.state !== 'ACTIVE') throw new SubmissionError('ACCOUNT_DELETING'); // since the request was let in\n", '', 'nothing is read'],
  ]],
];

function failingTests(t, file, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'deletion-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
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
  for (const file of [DATABASE, STEPS, SERVER]) assert.deepEqual(await failingTests(t, file), []);
});
