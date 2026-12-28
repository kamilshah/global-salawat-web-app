// Removes one protection of the app or the local server at a time, and expects the named test to fail. Synthetic data only.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { findBrowser } from '../client/lib/chromium.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'vite.config.mjs', 'src', 'migrations', 'design/prototype', 'tests/app', 'tests/client/lib/chromium.mjs'];
const OTHERS = 'another website open';
const ONLY_HERE = 'it starts only on 127.0.0.1';
const UNREAD = 'totals that can’t be read';
// test file, source file, then: what is protected, the text to replace (exactly one), the replacement, the test that must notice
const GROUPS = [
  ['server', 'src/local/server.mjs', [
    ['only this computer', 'if (host !== HERE) throw', 'if (false) throw', ONLY_HERE],
    ['never production', "if (env.NODE_ENV === 'production') throw", 'if (false) throw', ONLY_HERE],
    ['the Host header', 'asked !== own || ', '', OTHERS],
    ['the Origin header', ' || (origin !== undefined && origin !== `http://${own}`)', '', OTHERS],
    ['the page policy', "connect-src 'self'", 'connect-src *', 'every answer carries the page policy'],
  ]],
  ...(findBrowser() ? [
    ['home', 'src/app/useTotals.mjs', [
      ['a failed read leaves no number', "() => ({ state: 'failed' })", '() => shown', UNREAD],
      ['read again when looked at', "if (document.visibilityState === 'visible') readAfresh();", '', 'coming back to the app'],
      ['read again when online', "addEventListener('online', read);", '', 'coming back to the app'],
      ['the day ends', 'setTimeout(readAfresh, untilNextDay(now, zone) + 50)', '0', 'after midnight'],
      ['a device that slept', 'if (slept) readAfresh();', '', 'a device that slept'],
    ]],
    ['home', 'src/app/api.mjs', [
      ['the shape of the totals', 'if (!right) throw', 'if (false) throw', 'totals with a wrong shape'],
      ['nobody signed in', "if (response.status === 401 || response.status === 404) return null;", '', 'the stand-in sign-in'],
    ]],
    ['home', 'src/app/Home.jsx', [['today is that of the server', 'd.date === today', 'd.date === new Date().toISOString().slice(0, 10)', 'a device clock that is']]],
    ['home', 'src/app/useScreen.mjs', [['the focus moves', 'heading.current?.focus();', '', 'the screens change the title']]],
    ['home', 'src/app/App.jsx', [['the stand-in stays out', "import mark from", "import { session as made } from '../local/stand-in.mjs'; globalThis.made = made;\nimport mark from", 'the stand-in sign-in']]],
  ] : []),
];

function failingTests(t, file, target, edit, only = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'app-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, ...inherited } = process.env;
  const env = { ...inherited, ...only };
  return new Promise((resolve) => {
    execFile(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', `tests/app/${file}.test.mjs`], { cwd: dir, env, timeout: 90_000, maxBuffer: 1e8 }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of the app and the local server has a test that fails without it', { concurrency: 3 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([file, target, list]) => list.map(([name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, file, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    }, { APP_TEST_ONLY: expected, APP_TEST_PATIENCE: '4000' });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes, so a failure above means the removal was noticed', async (t) => {
  assert.deepEqual(await failingTests(t, 'server', 'src/app/app.css', (source) => source), []);
  if (findBrowser()) assert.deepEqual(await failingTests(t, 'home', 'src/app/app.css', (source) => source), []);
});
