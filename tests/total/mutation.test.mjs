// Removes one protection at a time, in a throwaway copy, and checks that the named test fails. Local SQLite, not Cloudflare D1.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/db', 'tests/total', 'tests/submissions', 'tests/signin', 'tests/synthetic'];
const PEOPLE = 'tests/total/people.test.mjs';
const ONCE = 'each account is counted once';
const BATCH = 'tests/total/batch.test.mjs';
const EXACTLY = 'it publishes at exactly';
const SLOT = 'a slot is used once';
const BY_HAND = 'a number can’t be put in';
const damaged = (reason) => `with something damaged nothing is published, the value stays, and the reason is told: ${reason}`;
const READ = 'tests/total/read.test.mjs';
const ADDED = 'tests/total/additions.test.mjs';
const ONE = 'there is one of each number';
const OLD = 'a database that held counts before';

// [test file, changed file, [[what, text, replacement, start of the test that must fail]]]
const AFTER = 'damage just after a published value';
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
  [BATCH, 'migrations/0008_public_total.sql', [
    ['one value', 'CREATE TABLE publication_basis (\n  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1)', 'CREATE TABLE publication_basis (\n  id INTEGER NOT NULL PRIMARY KEY', BY_HAND],
    ['a real slot', 'slot > 0 AND ', '', BY_HAND],
    ['the value is the rounded one', '\n      AND published_units = exact_units / step * step', '', BY_HAND],
    ['whole or nothing', ') IS 1)', '))', BY_HAND],
    ['made of the counters', 'WHEN NOT EXISTS (SELECT 1 FROM global_counter', 'WHEN 0 AND NOT EXISTS (SELECT 1 FROM global_counter', BY_HAND],
    ['a real period with the value', 'ended_period >= 1 AND ', '', BY_HAND],
    ['no replacement', 'BEFORE INSERT ON publication_basis BEGIN', 'BEFORE INSERT ON publication_basis WHEN 0 BEGIN', BY_HAND],
    ['no removal', 'BEFORE DELETE ON publication_basis BEGIN', 'BEFORE DELETE ON publication_basis WHEN 0 BEGIN', BY_HAND],
  ]],
  [BATCH, 'src/total/batch.mjs', [
    ['rounded down', "slot, step) AS (SELECT CAST(? AS INTEGER), CAST(? AS INTEGER))", "slot, step) AS (SELECT CAST(? AS INTEGER), ?)", 'the value is the exact'],
    ['a missing basis', 'b.id IS NULL OR ', '', damaged('COUNTER')],
    ['a missing period', 'p.id IS NULL OR ', '', damaged('COUNTER')],
    ['a missing number ever', 't.id IS NULL OR ', '', damaged('COUNTER')],
    ['a missing total', ' OR g.id IS NULL', '', damaged('COUNTER')],
    ['a missing note of the last batch', "if (!last) return tell('FAULT', 'COUNTER_MISSING');", "if (!last) return tell('NOT_YET');", damaged('COUNTER')],
    ['what is kept', 'm.kept = g.i AND ', '', damaged('MONTHS')],
    ['what was accepted', 'm.accepted = g.i AND ', '', damaged('MONTHS')],
    ['what was added', 'm.gross = g.g AND ', '', damaged('MONTHS')],
    ['what was corrected', ' AND m.corrected = g.c', '', damaged('MONTHS')],
    ['part of a basis', 'coalesce(b.slot, b.gross_added_units, b.corrected_units, b.exact_units, b.published_units, b.step, b.ended_period) IS NOT NULL', 'b.slot IS NOT NULL', damaged('VALUE')],
    ['missing is a fault', 'g.c >= b.corrected_units) IS NOT 1', 'g.c >= b.corrected_units) = 0', damaged('VALUE')],
    ['the exact total of the basis', 'b.exact_units = b.gross_added_units - b.corrected_units\n        AND ', '', damaged('VALUE')],
    ['no negative correction', 'b.corrected_units >= 0 AND ', '', damaged('VALUE')],
    ['no negative value', 'b.published_units >= 0 AND ', '', damaged('VALUE')],
    ['the value of the basis', ' AND b.published_units = b.exact_units / b.step * b.step', '', damaged('VALUE')],
    ['never less added', 'g.g >= b.gross_added_units AND ', '', damaged('VALUE')],
    ['never less corrected', ' AND g.c >= b.corrected_units)', ')', damaged('VALUE')],
    ['the number of the period', "      WHEN p.period_id <= b.ended_period OR p.n < (SELECT count(*) FROM account_counters WHERE last_period_id >= p.period_id) THEN 'PERIOD_TOO_LOW'\n", '', damaged('PERIOD')],
    ['a period that has ended', 'p.period_id <= b.ended_period OR ', '', AFTER],
    ['the period of the value', 'b.ended_period >= 1 AND ', '', damaged('VALUE')],
    ['repair to after the published value', 'coalesce(ended_period, 0) + 1', '1', AFTER],
    ['no repair without the value', "if (!(await db.all('SELECT 1 FROM publication_basis')).length) return", 'if (false) return', 'without the published value'],
    ['a period that went back', 'last_period_id >= p.period_id', 'last_period_id = p.period_id', damaged('PERIOD')],
    ['enough people now', 'p.n >= s.min_n AND ', '', EXACTLY],
    ['not one too many now', 'p.n >= s.min_n', 'p.n > s.min_n', EXACTLY],
    ['enough people ever', ' AND t.n >= s.min_ever', '', EXACTLY],
    ['not one too many ever', 't.n >= s.min_ever', 't.n > s.min_ever', EXACTLY],
    ['enough difference', ' AND abs(g.i / s.step * s.step - coalesce(b.published_units, 0)) >= s.min_delta', '', EXACTLY],
    ['a first value too', 'coalesce(b.published_units, 0)', 'coalesce(b.published_units, -1000)', EXACTLY],
    ['down too', 'abs(g.i / s.step * s.step - coalesce(b.published_units, 0))', '(g.i / s.step * s.step - coalesce(b.published_units, 0))', 'the difference is measured'],
    ['a slot once', 'WHERE last_slot < (SELECT slot FROM s)`', '`', SLOT],
    ['only its own work', "WHERE run = ? AND outcome = 'PUBLISHED'", "WHERE ? <> '' AND outcome = 'PUBLISHED'", SLOT],
    ['a new period', 'period_id = period_id + 1, n = 0', 'period_id = period_id + 1', 'the difference is measured'],
    ['a later slot is told', "last.last_slot > slot ? 'SLOT_AHEAD' : ", '', SLOT],
    ['one transaction', "        [NEXT_PERIOD, run],\n      ]);", "      ]);\n      await db.batch([[NEXT_PERIOD, run]]);", 'two batches at once'],
    ['repair to the latest period', '(SELECT max(last_period_id) FROM account_counters)', 'NULL', 'after the number of the period'],
    ['repair of what is there', ' ON CONFLICT (id) DO UPDATE SET period_id = excluded.period_id, n = excluded.n', ' ON CONFLICT DO NOTHING', 'after the number of the period'],
    ['every value', "throw new Error(`${name} is [TBD]`)", 'continue', 'it does not start'],
  ]],
  [ADDED, 'src/total/batch.mjs', [
    ['enough additions', 'a.n >= s.min_added AND ', '', 'it publishes at exactly enough separate'],
    ['not one too many additions', 'a.n >= s.min_added', 'a.n > s.min_added', 'it publishes at exactly enough separate'],
    ['counted again from 0', "        [COUNT_AGAIN, run],\n", '', 'it publishes at exactly enough separate'],
    ['only its own work', 'addition_cohort SET n = 0 WHERE ${OWN}', "addition_cohort SET n = 0 WHERE ? <> ''", 'enough additions without'],
    ['a missing number of additions', ' OR a.id IS NULL', '', 'without its number of additions'],
    ['people too, if any of them counted', 'p.n = 0 AND s.min_added', 's.min_added', 'with counts of accounts waiting'],
    ['no people are needed where nobody has an account', ' OR p.n = 0 AND s.min_added > 0', '', 'it publishes at exactly enough separate'],
    ['not where people need an account', 'p.n = 0 AND s.min_added > 0', 'p.n = 0', 'where people need an account'],
  ]],
  [READ, 'src/total/read.mjs', [
    ['no parameter', "if (new URL(request.url).search) throw new SubmissionError('VALIDATION_FAILED');", '', 'a parameter is refused'],
    ['only the public number', 'SELECT published_units FROM', 'SELECT exact_units AS published_units FROM', 'null before the first'],
    ['known by the number alone', '`"${total ?? \'none\'}"`', '`"${Date.now()}-${total}"`', 'while too few took part'],
    ['kept for a fixed time', 'max-age=${seconds}', 'max-age=${seconds - (Date.now() % 7)}', 'while too few took part'],
    ['the time must be given', "throw new Error('TOTAL_MAX_AGE is [TBD]');", ';', 'it does not start without the time'],
  ]],
];

function failingTests(t, file, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'total-mutant-'));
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
  for (const file of [PEOPLE, BATCH, READ, ADDED, 'tests/total/history.test.mjs']) assert.deepEqual(await failingTests(t, file), []);
});
