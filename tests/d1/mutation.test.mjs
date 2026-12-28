// Removes one part of the D1 adapter at a time, in a throwaway copy, and checks that the named test fails.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const [NAMES, BUSY, QUOTED, SENT] = ['an error of the database has', 'a passing fault', 'an error that only quotes', 'a question gives its rows'];
const PASSING = ['Your account has exceeded D1\'s ', 'Exceeded maximum DB size', 'D1 DB ', "D1 DB's ", 'Internal error ', 'Network connection lost', 'Replica disconnected', 'Cannot resolve D1 DB'];
const REMOVALS = [
  ['the words of D1 before a name', '(?:D1_ERROR: )?', '', NAMES],
  ['the words of D1 after a name', '(?:: (SQLITE_[A-Z]+)(?: \\(extended: \\w+\\))?)?$/', '()$/', NAMES],
  ['the longer code', '(?: \\(extended: \\w+\\))?', '', NAMES],
  ['the first error is kept', 'return new Error(message, { cause: error })', 'return new Error(message)', NAMES],
  ['a lock', "code === 'SQLITE_BUSY' || ", '', BUSY],
  ['only words of D1 itself', '!code && ', '', QUOTED],
  ['only at the start', '/^(?:Your', '/(?:Your', QUOTED],
  ['errors of a batch', 'run(async () => { await d1.batch(statements.map(ready)); })', 'd1.batch(statements.map(ready)).then(() => {})', NAMES],
  ['a batch as one', 'await d1.batch(statements.map(ready));', 'for (const s of statements) await ready(s).all();', SENT],
  ...PASSING.map((text) => [`passing: ${text}`, `${text}|`, 'no such text|', BUSY]),
  ['passing: the last one', "|Can't read from request stream", '', BUSY],
];

function failingTests(t, edit = (source) => source) {
  const dir = mkdtempSync(join(tmpdir(), 'd1-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of ['package.json', 'src/db', 'tests/d1/adapter.test.mjs']) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  writeFileSync(join(dir, 'src/db/d1.mjs'), edit(readFileSync(join(dir, 'src/db/d1.mjs'), 'utf8')));
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  return new Promise((resolve) => {
    execFile(process.execPath, ['--test', '--test-reporter=tap', 'tests/d1/adapter.test.mjs'], { cwd: dir, env, timeout: 60_000 }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each part of the D1 adapter has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(REMOVALS.map(([name, text, replacement, expected]) => t.test(name, async (t) => {
    const failed = await failingTests(t, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  })));
});

test('the unchanged copy passes', async (t) => assert.deepEqual(await failingTests(t), []));
