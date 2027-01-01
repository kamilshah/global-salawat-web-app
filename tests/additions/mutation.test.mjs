// Removes one protection at a time, in a throwaway copy, and checks that the named test fails. Local SQLite, not Cloudflare D1.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/db/lib', 'tests/additions', 'tests/submissions/lib', 'tests/synthetic/lib'];
const RULES = 'tests/additions/additions.test.mjs';
const SCHEMA = 'tests/additions/schema.test.mjs';
const [HOURLY, SEPARATE, ONCE, KEPT, LOST, LATE, BACK, ENDED, BETWEEN, CEILING, CLEAR, STRANGE, VALUES, STORED, SENSE, CHANGE, MISSING, ONE, FULL, GONE, PLAN] = [
  'when a code ends is rounded', 'of the separate additions', 'a number is added once', 'what is stored is', 'an answer that is lost', 'a retry is new up to', 'a number is taken back once', 'a code that is not known', 'another request saves',
  'all additions of 24 hours', 'ended codes go', 'a request with anything else', 'it doesn’t start', 'a code is stored once', 'only what makes sense', 'of a stored one only', 'without one of its counters', 'there is one number',
  'another request saves the same code in between and the ceiling', 'the code was there', 'the order of the additions',
];

// [test file, changed file, [[what, text, replacement, start of the test that must fail]]]
const GROUPS = [
  [RULES, 'src/additions/handler.mjs', [
    ['the same units', "if (row && row.units !== units) throw new SubmissionError('OP_CONFLICT');", '', ONCE],
    ['one code in capitals too', 'code.toLowerCase()', 'code', ONCE],
    ['the first answer', '      if (before) return before;\n', '', LOST],
    ['the age of a retry', "      if (triedFor > RETRY_FOR / MINUTE) throw new SubmissionError('OP_TOO_OLD');\n", '', LATE],
    ['not one minute too early', 'triedFor > RETRY_FOR / MINUTE', 'triedFor >= RETRY_FOR / MINUTE', LATE],
    ['the code ends when it says', 'undone = 0 AND expires_at > ?', 'undone = 0 AND ? > 0', ENDED],
    ['told that it has ended', 'if (!row || row.expires_at <= now)', 'if (!row)', ENDED],
    ['told that it is not known', 'if (!row || row.expires_at <= now)', 'if (row?.expires_at <= now)', ENDED],
    ['ends at a whole hour', 'Math.ceil((now + CODE_KEPT) / HOUR) * HOUR', 'now + CODE_KEPT', HOURLY],
    ['the winner', '        if (winner) return winner;\n', '', BETWEEN],
    ['the ceiling', '+ ? <= ?`', '+ ? <= ? + 1e9`', CEILING],
    ['of 24 hours', 'now + CODE_KEPT - DAY', 'now', CEILING],
    ['to the millisecond', 'FROM additions WHERE expires_at > ?)', 'FROM additions WHERE expires_at >= ?)', CEILING],
    ['told that it is not counted', "if (!row) throw new SubmissionError('DAY_FULL');", 'if (!row) return answer(201, \'ADDED\', { units });', CEILING],
    ['other units also when the day is full', "      if (row.units !== units) throw new SubmissionError('OP_CONFLICT');\n", '', FULL],
    ['what is stored is the answer', "answer(201, 'ADDED', row)", "answer(201, 'ADDED', { units })", FULL],
    ['to be tried again', "        throw new SubmissionError('STORAGE_TRANSIENT');\n", '', GONE],
    ['the minute that is lost', 'if (settings.CODE_SLACK < 5 * MINUTE)', 'if (false)', VALUES],
    ['small steps', 'LIMIT ?)', 'LIMIT ? * 100)', CLEAR],
    ['a few steps at a time', 'step < CLEAR_STEPS', 'true', CLEAR],
    ['only ended ones', 'WHERE expires_at <= ? LIMIT ?)', 'WHERE expires_at <= ? + 1e9 LIMIT ?)', CLEAR],
    ['nothing else in it', '  need(Object.keys(body).length === count);\n', '', STRANGE],
    ['a random code', 'CODE.test(body.code)', 'body.code', STRANGE],
    ['a whole number', 'Number.isInteger(units) && ', '', STRANGE],
    ['at least 1', 'units >= 1 && ', '', STRANGE],
    ['the most at once', ' && units <= MAX_UNITS', '', STRANGE],
    ['a whole number of minutes', 'Number.isSafeInteger(triedFor) && ', '', STRANGE],
    ['no time to come', ' && triedFor >= 0', '', STRANGE],
    ['the hash', "await hash(given)", 'given', KEPT],
    ['each value', "throw new Error(`${name} is [TBD]`)", 'continue', VALUES],
    ['a code outlives its retries', 'Math.max(settings.RETRY_FOR + settings.CODE_SLACK, DAY)', 'DAY', VALUES],
    ['a code lasts for the ceiling', 'Math.max(settings.RETRY_FOR + settings.CODE_SLACK, DAY)', 'settings.RETRY_FOR + settings.CODE_SLACK', VALUES],
  ]],
  [RULES, 'migrations/0018_additions.sql', [
    ['units in the pool', 'pool_units = pool_units + NEW.units', 'pool_units = pool_units', ONCE],
    ['counted as separate', '  UPDATE addition_cohort SET n = n + 1;\n', '', ONCE],
    ['taken back from everything', 'UPDATE global_counter SET corrected_units = corrected_units + NEW.units;', '', BACK],
    ['taken back from the month', 'accepted_units = accepted_units - NEW.units', 'accepted_units = accepted_units', BACK],
    ['what was taken back is not counted as separate', 'n = n - 1', 'n = n', SEPARATE],
    ['only of this period', ' WHERE NEW.period = (SELECT period_id FROM period_cohort)', '', SEPARATE],
  ]],
  [SCHEMA, 'migrations/0018_additions.sql', [
    ['once', "  SELECT RAISE(ABORT, 'ADDITION_KNOWN') WHERE EXISTS (SELECT 1 FROM additions WHERE code = NEW.code);\n", '', STORED],
    ['not taken back from the start', "  SELECT RAISE(ABORT, 'ADDITION_FIXED') WHERE NEW.undone = 1;\n", '', SENSE],
    ['a hash and no code', " CHECK (length(code) = 64 AND code NOT GLOB '*[^0-9a-f]*')", '', SENSE],
    ['a number', ' CHECK (units >= 1)', '', SENSE],
    ['no order', ', WITHOUT ROWID', '', PLAN],
    ['the index is enough', '(expires_at, units)', '(expires_at)', PLAN],
    ['a real month', " CHECK (month IS strftime('%Y-%m', month || '-01'))", '', SENSE],
    ['a real period', ' CHECK (period >= 1)', '', SENSE],
    ['the period stays', ' AND NEW.period = OLD.period', '', CHANGE],
    ['yes or no', ' CHECK (undone IN (0, 1))', '', SENSE],
    ['only once back', 'OLD.undone = 0 AND ', '', CHANGE],
    ['only back', 'NEW.undone = 1 AND ', '', CHANGE],
    ['the code stays', 'NEW.code = OLD.code AND ', '', CHANGE],
    ['the units stay', 'NEW.units = OLD.units AND ', '', CHANGE],
    ['the month stays', ' AND NEW.month = OLD.month', '', CHANGE],
    ['the end stays', ' AND NEW.expires_at = OLD.expires_at', '', CHANGE],
    ['the total is there', 'WHERE NOT EXISTS (SELECT 1 FROM global_counter) OR NOT EXISTS (SELECT 1 FROM addition_cohort)', 'WHERE NOT EXISTS (SELECT 1 FROM addition_cohort)', MISSING],
    ['the number of additions is there', 'FROM global_counter) OR NOT EXISTS (SELECT 1 FROM addition_cohort)', 'FROM global_counter)', MISSING],
    ['the total is there to take back from', 'NOT EXISTS (SELECT 1 FROM global_counter) OR NOT EXISTS (SELECT 1 FROM month_totals WHERE', 'NOT EXISTS (SELECT 1 FROM month_totals WHERE', MISSING],
    ['the month is there to take back from', ' OR NOT EXISTS (SELECT 1 FROM month_totals WHERE attributed_month = NEW.month)', '', MISSING],
    ['the period is there to take back in', '      OR NOT EXISTS (SELECT 1 FROM period_cohort) OR', '      OR', MISSING],
    ['the number of additions is there to take back from', 'FROM period_cohort) OR NOT EXISTS (SELECT 1 FROM addition_cohort)', 'FROM period_cohort)', MISSING],
    ['one number', ' CHECK (id = 1)', '', ONE],
    ['not below 0', ' CHECK (n >= 0)', '', ONE],
  ]],
];

function failingTests(t, file, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'additions-mutant-'));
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

test('each protection of counting without an account has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([file, target, list]) => list.map(([name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => {
  for (const file of [RULES, SCHEMA]) assert.deepEqual(await failingTests(t, file), []);
});
