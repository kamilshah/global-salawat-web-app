// Removes one protection at a time, in a throwaway copy, and checks that the named test fails. Local SQLite, not Cloudflare D1.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/db', 'tests/total', 'tests/submissions', 'tests/synthetic'];
const PEOPLE = 'tests/total/people.test.mjs';
const ONCE = 'each account is counted once';
const ONE = 'there is one of each number';
const OLD = 'a database that held counts before';

// [test file, changed file, [[what, text, replacement, start of the test that must fail]]]
const GROUPS = [
  [PEOPLE, 'migrations/0007_taking_part.sql', [
    ['one period', "CREATE TABLE period_cohort (\n  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1)", "CREATE TABLE period_cohort (\n  id INTEGER NOT NULL PRIMARY KEY", ONE],
    ['one number ever', "CREATE TABLE total_cohort (\n  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1)", "CREATE TABLE total_cohort (\n  id INTEGER NOT NULL PRIMARY KEY", ONE],
    ['a real period', ' CHECK (period_id >= 1)', '', ONE],
    ['the period is not below 0', "CHECK (period_id >= 1),\n  n INTEGER NOT NULL CHECK (n >= 0)", "CHECK (period_id >= 1),\n  n INTEGER NOT NULL", ONE],
    ['the number ever is not below 0', "CHECK (id = 1),\n  n INTEGER NOT NULL CHECK (n >= 0)", "CHECK (id = 1),\n  n INTEGER NOT NULL", ONE],
    ['whether ever is yes or no', ' CHECK (ever_contributed IN (0, 1))', '', ONE],
    ['taken over by the time of the last count', 'WHERE last_accepted_at IS NOT NULL', "WHERE account_id IN (SELECT account_id FROM ledger)", OLD],
    ['the period is taken over', "INSERT INTO period_cohort (id, period_id, n) SELECT 1, 1, count(*)", 'INSERT INTO period_cohort (id, period_id, n) SELECT 1, 1, 0', OLD],
    ['the number ever is taken over', "INSERT INTO total_cohort (id, n) SELECT 1, count(*)", 'INSERT INTO total_cohort (id, n) SELECT 1, 0', OLD],
    ['nothing without the period', 'NOT EXISTS (SELECT 1 FROM period_cohort) OR ', '', 'without its numbers'],
    ['nothing without the number ever', ' OR NOT EXISTS (SELECT 1 FROM total_cohort)', '', 'without its numbers'],
    ['once in a period', '(SELECT last_period_id FROM account_counters WHERE account_id = NEW.account_id) IS NOT period_id', '1', ONCE],
    ['once ever', '(SELECT ever_contributed FROM account_counters WHERE account_id = NEW.account_id) = 0', '1', ONCE],
    ['only on its own account', "ever_contributed = 1\n    WHERE account_id = NEW.account_id", 'ever_contributed = 1', ONCE],
  ]],
];

function failingTests(t, file, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'total-mutant-'));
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

test('each protection of the public total has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([file, target, list]) => list.map(([name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => {
  for (const file of [PEOPLE]) assert.deepEqual(await failingTests(t, file), []);
});
