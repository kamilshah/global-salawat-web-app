// Removes one protection of the operator's page at a time, in a throwaway copy, and checks that the named test fails. Synthetic data only.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/db/lib', 'tests/submissions/lib', 'tests/signin/lib', 'tests/groups/lib', 'tests/operator/operator.test.mjs'];
const HANDLER = 'src/operator/handler.mjs';
const TABLES = 'migrations/0018_operator.sql';
const LISTED = 'only a listed account';
const SETTING = 'without a setting';
const VISIT = 'a visit ends';
const TRIES = 'after five wrong tries';
const TOLD = 'a report is told with';
const GONE = 'what was deleted';
const DEALT = 'dealing with a report';
const KEPT = 'a report goes 90 days';
const LOGGED = 'nothing of a report';

// [file, what is protected, text (exactly one), replacement, start of the test that must fail]
const LIST = [
  [HANDLER, 'only who is listed', 'works && operator.accounts?.includes(ref)', 'works', LISTED],
  [HANDLER, 'a code that is long enough', 'operator.code.length >= SHORTEST', 'true', SETTING],
  [HANDLER, 'reading needs the code', 'await inside(principal, request);', 'await listed(principal, request);', LISTED],
  [HANDLER, 'dealing needs the code', 'await inside(changer, request);', 'await listed(changer, request);', LISTED],
  [HANDLER, 'the right code', "need(await hashToken(code.trim()) === await hashToken(operator.code), 'OPERATOR_CODE');", '', LISTED],
  [HANDLER, 'the end of a visit', 'until !== null && clock() < Number(until)', 'until !== null', VISIT],
  [HANDLER, 'one sign-in', "`operator.${await hashToken(readCookie(request, 'session'))}`", "'operator'", VISIT],
  [HANDLER, 'how many tries', "need(tries <= TRIES, 'OPERATOR_LOCKED');", '', TRIES],
  [HANDLER, 'the next hour', 'iif(hour = excluded.hour, tries + 1, 1)', 'tries + 1', TRIES],
  [HANDLER, 'counting starts again', "    await db.batch([['DELETE FROM operator_tries WHERE account_id = ?', id]]);\n", '', TRIES],
  [HANDLER, 'no id of a group', '({ group_id: group, group_name: name,', '({ group_name: name,', TOLD],
  [HANDLER, 'the words as they were', 'then: { group: name, about, name: reported }', 'then: { group: name, name: reported }', TOLD],
  [HANDLER, 'a group that has gone', 'now.get(group) ?? null', 'now.get(group) ?? {}', GONE],
  [HANDLER, 'a reason', '    need(reason);\n', '', DEALT],
  [HANDLER, 'once', "need(now.dealt_why === reason, 'REPORT_DEALT');", '', DEALT],
  [HANDLER, 'a report that is there', "need(now, 'NOT_FOUND');", 'if (!now) return { status: 200, outcome: \'DEALT\', body: {} };', DEALT],
  [HANDLER, 'those that wait come first', 'p.dealt_day IS NOT NULL, ', '', DEALT],
  [HANDLER, '90 days', 'KEPT_DAYS = 90', 'KEPT_DAYS = 91', KEPT],
  [HANDLER, 'and not fewer', 'KEPT_DAYS = 90', 'KEPT_DAYS = 89', KEPT],
  ['src/routes.mjs', 'only from the app', 'change(`operator-${name}`, handle)', 'handle', LISTED],
  ['src/routes.mjs', 'the clear-out', ' await desk.clean();', '', KEPT],
  [TABLES, 'not lost while it waits', "WHEN OLD.dealt_day IS NULL BEGIN\n  SELECT RAISE(ABORT, 'REPORT_WAITS');", "WHEN OLD.dealt_day IS NULL BEGIN\n  SELECT 1;", KEPT],
  [TABLES, 'the tries go with the account', 'DELETE FROM operator_tries WHERE account_id = NEW.id;', 'SELECT 1;', LOGGED],
];

function failingTests(t, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'operator-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true, filter: (from) => !from.includes('.wrangler') });
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  return new Promise((resolve) => {
    execFile(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', 'tests/operator/operator.test.mjs'], { cwd: dir, env, timeout: 60_000 }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of the operator’s page has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(LIST.map(([target, name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  })));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => assert.deepEqual(await failingTests(t, HANDLER, (source) => source), []));
