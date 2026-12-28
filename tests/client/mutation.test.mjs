// Removes one protection of the client modules at a time, in a throwaway copy, and checks that the named test fails.
// The shipped code has no switches and is never changed.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'tests/client'];

const EXPIRES = 'a count or a waiting entry that is too old';
const AGAIN = 'adding an expired count again';
const ATTENTION = 'only an entry that needs attention';
const OTHER_COUNT = 'a tap on another date';
const FORM = 'the same form sent twice';
const NUMBER = 'a number that is not whole';
const START = 'it does not start without';

// [test file, code to change, [[protection, text, replacement, start of the test that must fail], ...]]
const GROUPS = [
  ['counter', 'src/client/counter.mjs', [
    ['too old is marked', 'if ([\'open\', \'waiting\'].includes(item.state) && tooOld(item, now)) item.state = \'expired\';', ';', EXPIRES],
    ['a waiting entry expires too', "['open', 'waiting'].includes(item.state) && tooOld", "item.state === 'open' && tooOld", EXPIRES],
    ['the age limit is inclusive', 'now - item.claimedAt > config', 'now - item.claimedAt >= config', EXPIRES],
    ['a count belongs to one date', ' && i.localDate === today', '', OTHER_COUNT],
    ['a count has a maximum', ' && i.units < config.MAX_UNITS_PER_OP', '', OTHER_COUNT],
    ['only an open count grows', "i.state === 'open' && i.localDate", 'i.localDate', 'Submit twice makes nothing new'],
    ['only an open count is reduced', "findLastIndex((i) => i.state === 'open')", 'length - 1', 'one can be taken off'],
    ['an empty count is gone', 'if (items[at].units === 0) items.splice(at, 1);', '', 'one can be taken off'],
    ['Submit leaves the rest alone', "if (item.state === 'open') item.state = 'waiting';", "item.state = 'waiting';", EXPIRES],
    ['one entry for one form', 'if (stored === null) items.push', 'items.push', FORM],
    ['a form sent twice at once waits its turn', 'turn = added.catch(() => {});', '', FORM],
    ['a used form takes no other number', "if (stored !== null && stored !== number) throw new Error('this form was already sent with another number');", '', 'a form stores the number last typed'],
    ['a failed form is not used up', 'const view = await step((items, now)', 'const before = stored; stored = number; const view = await step((items, now)', 'a form stores the number last typed'],
    ['whole numbers only', '/^\\d+$/.test(text)', 'true', NUMBER],
    ['1 or more', 'number < 1 || ', '', NUMBER],
    ['a typed number has a maximum', ' || number > config.MAX_UNITS_PER_OP', '', NUMBER],
    ['the old entry is replaced', 'items[at] = newItem(', "items[items.length] = newItem(", AGAIN],
    ['only what is allowed is added again', "'canAddAgain')", "'opId')", ATTENTION],
    ['only what is allowed is removed', "'canRemove')", "'opId')", ATTENTION],
    ['the age is that of the oldest', 'Math.max(...open', 'Math.min(...open', 'the age of the oldest'],
    ['the reminder', 'oldest >= config.REMIND_AFTER', 'false', 'the age of the oldest'],
    ['an account is needed', "if (typeof account !== 'string' || !account) throw new Error('an account is needed');", '', START],
  ]],
  ['counter', 'src/client/settings.mjs', [
    ['no [TBD] value', 'if (value === TBD) throw', 'if (false) throw', START],
    ['whole numbers from 1', '!Number.isSafeInteger(value) || value < 1', 'false', START],
    ['known settings only', 'if (!NAMES.includes(name)) throw', 'if (false) throw', START],
    ['a reminder before the limit', 'if (values.REMIND_AFTER >= values.MAX_OP_AGE) throw', 'if (false) throw', START],
  ]],
];

function failingTests(t, file, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'client-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  if (target) writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  return new Promise((resolve) => {
    execFile(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', `tests/client/${file}.test.mjs`], { cwd: dir, env, timeout: 60_000 }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of the client modules has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([file, target, list]) => list.map(([name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => {
  for (const file of new Set(GROUPS.map(([file]) => file))) assert.deepEqual(await failingTests(t, file), []);
});
