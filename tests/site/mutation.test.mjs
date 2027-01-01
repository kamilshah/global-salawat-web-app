// Removes one protection of the private test site at a time, in a throwaway copy, and checks that the named test fails.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const COPIED = ['package.json', 'src', 'migrations', 'tests/db/lib', 'tests/site/site.test.mjs'];
const [NOTHING, RIGHT, LONGER, SHORT, STRICT, USED, CLOSED, RESTORED, TIMER, PARTS, OVER, POLICY, FAULT] = [
  'without the code no address', 'the right code lets', 'nobody can lengthen', 'without a code that is long', 'its made-up Google is as strict', 'a code of the made-up Google works', 'closed: nothing of the app',
  'restored from before', 'the timer cleans up', 'one part of the timer', 'over a limit', 'every answer carries', 'a fault nobody foresaw',
];
const GROUPS = [
  ['src/site/gate.mjs', [
    ['the time ends', 'clock() < Number(until)', 'true', RIGHT],
    ['the right code', 'await hashToken(given) !== await hashToken(code)', 'false', RIGHT],
    ['a code at all', "typeof code === 'string' && code.length >= SHORTEST", "typeof code === 'string'", SHORT],
  ]],
  ['src/site/seal.mjs', [
    ['the proof', "await crypto.subtle.verify('HMAC', await keyOf(secret), given, bytes(`${purpose}.${text}`)) ? text : null", 'text', LONGER],
    ['the secret', 'bytes(secret)', "bytes('x')", LONGER],
  ]],
  ['src/site/site.mjs', [
    ['the lock', 'if (!await gate.letsIn(request)) return', 'if (false) return', NOTHING],
    ['the lock before the files', '    if (!ofServer) return files(request);\n', '', RIGHT],
    ['closed', 'if (!open) return wantsPage', 'if (false) return wantsPage', CLOSED],
    ['the timer while closed', "if (!open) return step('delete-again'", "if (false) return step('delete-again'", CLOSED],
    ['deleted again', 'await deletion.deleteAgain(); ', '', RESTORED],
    ['old group totals cleared', 'await figures.clear(); ', '', RESTORED],
    ['group totals made by the timer', "      await step('group-totals', () => figures.run());\n", '', PARTS],
    ['cleaned up', "      await step('clean-up', createRoutes({ ...services, deletion, origin: '', google: null }).clean);\n", '', TIMER],
    ['deletions gone on with', '      await deletion.goOnAll();\n', '', TIMER],
    ['once a day where people have no account', 'withoutAccount === true ? ADDITION_BATCH_SETTINGS : ', '', 'with it on the shared total'],
    ['each part alone', ".catch(() => log({ event, outcome: 'STOPPED' }))", '', PARTS],
    ['the limit on codes', 'if (!await limits.signIn(request)) return', 'if (false) return', OVER],
    ['the limits of the app', 'deletion, limits, origin', 'deletion, origin', OVER],
    ['the page policy', "if (!response.headers.has(name)) response.headers.set(name, value);", '', POLICY],
    ['only one page with a form', "headers: { 'content-type': 'text/html; charset=utf-8',", "headers: { 'content-security-policy': \"default-src 'none'; form-action 'self'; frame-ancestors 'none'\", 'content-type': 'text/html; charset=utf-8',", POLICY],
    ['not listed', "      response.headers.set('x-robots-tag', 'noindex, nofollow');\n", '', POLICY],
    ['files asked for again', "response.headers.set('cache-control', 'private, no-cache')", '0', POLICY],
    ['a fault without words', ".catch(() => refuse('INTERNAL')(request))", '', FAULT],
  ]],
  ['src/routes.mjs', [
    ['only exactly on', 'withoutAccount === true', 'withoutAccount', 'where it is off nothing'],
    ['only from the app', "    return change(event, async (request) => (await", "    return ((_, f) => f)(event, async (request) => (await", 'another website can’t add'],
    ['the limit of an address', '(await (limits?.add?.(request) ?? true) ? handle(request) : refuse(request))', 'handle(request)', 'over the limit of an address'],
    ['ended codes go', ' await additions?.clean();', '', 'with it on the shared total'],
  ]],
  ['src/site/worker.mjs', [
    ['only the value on', "env.COUNT_WITHOUT_ACCOUNT === 'on'", '!!env.COUNT_WITHOUT_ACCOUNT', 'counting without an account is off'],
    ['each address by itself', "within(env.ADD_LIMIT, addressOf(request))", "within(env.ADD_LIMIT, 'all')", 'the limit on the host'],
    ['a limiter that is not there', 'return (await limiter.limit({ key })).success;', 'return limiter.limit({ key }).then((r) => r.success);', 'a limiter that fails'],
  ]],
  ['src/site/made-up-google.mjs', [
    ['what the app must send', 'if (!right) return null;', '', STRICT],
    ['a sealed code', "await open(secret, 'code', fields.get('code'))", "fields.get('code').split('.')[0]", USED],
    ['a code ends', 'now < given.until && ', '', USED],
  ]],
];

function failingTests(t, target, edit) {
  const dir = mkdtempSync(join(tmpdir(), 'site-mutant-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of COPIED) cpSync(join(ROOT, path), join(dir, path), { recursive: true });
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  if (target) writeFileSync(join(dir, target), edit(readFileSync(join(dir, target), 'utf8')));
  const { NODE_TEST_CONTEXT, ...env } = process.env;
  return new Promise((resolve) => {
    execFile(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', 'tests/site/site.test.mjs'], { cwd: dir, env, timeout: 60_000 }, (_error, stdout) => {
      resolve([...stdout.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    });
  });
}

test('each protection of the site has a test that fails without it', { concurrency: 4 }, async (t) => {
  await Promise.all(GROUPS.flatMap(([target, list]) => list.map(([name, text, replacement, expected]) => t.test(`${expected} | ${name}`, async (t) => {
    const failed = await failingTests(t, target, (source) => {
      assert.equal(source.split(text).length, 2, `expected exactly one: ${text}`);
      return source.replace(text, () => replacement);
    });
    assert.ok(failed.some((title) => title.startsWith(expected)), `"${expected}" still passes; failed: ${failed.join('; ') || 'none'}`);
  }))));
});

test('the unchanged copy passes', async (t) => assert.deepEqual(await failingTests(t), []));
