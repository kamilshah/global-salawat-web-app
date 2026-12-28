// Putting the private test site online (#129): scripts/private-site.mjs and its workflow, with a made-up Cloudflare. Nothing goes online.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { testSite } from '../../scripts/private-site.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CONFIG = readFileSync(join(ROOT, 'src/site/wrangler.jsonc'), 'utf8');
const [MAIN, JOURNAL] = ['salawat-private-test-main', 'salawat-private-test-journal'];
const KEYS = { CLOUDFLARE_API_TOKEN: 'made-up-token', CLOUDFLARE_ACCOUNT_ID: 'made-up-account', SITE_CODE: 'made-up-code-for-the-tests' };
const [ID, OTHER] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
const both = () => [{ name: MAIN, uuid: ID, jurisdiction: 'eu' }, { name: JOURNAL, uuid: OTHER, jurisdiction: 'eu' }];

/** A made-up Cloudflare account with these databases, and the site as it answers once it is online. */
function cloudflare(t, { databases = [], workers = [], site = {}, previews = false, address = 'made-up-place', failing = '' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'online-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'src/site'), { recursive: true });
  writeFileSync(join(root, 'src/site/wrangler.jsonc'), CONFIG);
  const done = [];
  const lines = [];
  let vars = '';
  const api = (method, path, body) => {
    if (path.startsWith('/d1/database?')) return databases.map(({ jurisdiction, ...d }) => d);
    if (path === '/d1/database') { done.push(['create', body.name, body.jurisdiction]); databases.push({ name: body.name, uuid: databases.length ? OTHER : ID, jurisdiction: body.jurisdiction }); return databases.at(-1); }
    if (path.includes('/time_travel/restore?')) { done.push(['restore', path.split('/')[3], path.split('?')[1]]); return { previous_bookmark: 'made-up-bookmark' }; }
    if (path.startsWith('/d1/database/')) return databases.find((d) => path.endsWith(d.uuid));
    if (path === '/workers/workers') return workers.map((name) => ({ id: 'x', name }));
    if (path === '/workers/subdomain') return { subdomain: address };
    if (path === '/workers/scripts/salawat-private-test/subdomain') return { enabled: true, previews_enabled: previews };
    throw new Error(path);
  };
  const ask = async (url, { method = 'GET', headers = {}, body } = {}) => {
    const { origin, pathname, search } = new URL(url);
    if (origin === 'https://api.cloudflare.com') {
      assert.equal(headers.authorization, 'Bearer made-up-token');
      const place = '/client/v4/accounts/made-up-account';
      assert.ok(pathname.startsWith(place));
      return Response.json({ success: true, result: api(method, pathname.slice(place.length) + search, body && JSON.parse(body)) });
    }
    assert.equal(origin, `https://salawat-private-test.${address}.workers.dev`);
    assert.equal(headers.authorization, undefined);
    if (pathname === '/gate') return new Response(null, { status: String(body) === `code=${KEYS.SITE_CODE}` ? 303 : 401, headers: { 'set-cookie': '__Host-gate=x; Path=/' } });
    if (!headers.cookie) return new Response('x', { status: site[pathname] ?? 401 });
    return vars === 'OPEN:yes' ? Response.json({ total: null }) : Response.json({ code: 'CLOSED' }, { status: 503 });
  };
  const run = (...args) => {
    const file = args[args.indexOf('--config') + 1];
    done.push([args.slice(0, 3).join(' '), ...(args[0] === 'deploy' ? [args[args.indexOf('--var') + 1]] : [args[3]])]);
    if (args[0] === 'deploy') { vars = args[args.indexOf('--var') + 1]; done.push(['secrets', readFileSync(args[args.indexOf('--secrets-file') + 1], 'utf8')]); }
    done.config = readFileSync(file, 'utf8');
    if (failing && args.join(' ').includes(failing)) throw Object.assign(new Error('failed'), { stdout: `https://salawat-private-test.${address}.workers.dev made-up-account`, stderr: 'a reason' });
  };
  const start = (what, { env = KEYS, time = '' } = {}) => testSite({ what, time, env, root, ask, run, tell: (line) => lines.push(line), wait: async () => {}, now: Date.parse('2027-01-31T12:00:00Z') });
  return { start, done, lines, root, databases };
}

test('the first time it makes both databases in the EU, prepares them, and puts the site online, open and locked', async (t) => {
  const c = cloudflare(t);
  await c.start('open');
  assert.deepEqual(c.done.slice(0), [
    ['create', MAIN, 'eu'], ['create', JOURNAL, 'eu'], ['d1 migrations apply', 'DB'], ['d1 migrations apply', 'JOURNAL'],
    ['deploy --config ' + join(c.root, 'src/site/online.jsonc'), 'OPEN:yes'], ['secrets', JSON.stringify({ SITE_CODE: KEYS.SITE_CODE })],
  ]);
  assert.ok(c.done.config.includes(`"database_id": "${ID}"`) && c.done.config.includes(`"database_id": "${OTHER}"`) && !c.done.config.includes('_ID"'));
  assert.deepEqual(readdirSync(join(c.root, 'src/site')), ['wrangler.jsonc'], 'nothing of it is left behind');
  assert.match(c.lines.at(-1), /online and open/);
});

test('the next time it uses the databases that are there', async (t) => {
  const c = cloudflare(t, { databases: both() });
  await c.start('closed');
  assert.ok(!c.done.some(([what]) => what === 'create'));
  assert.match(c.lines.at(-1), /online and closed/);
});

test('with any other database in the account, or only one of its own, it stops before it changes anything', async (t) => {
  for (const [databases, why] of [
    [[{ name: 'global-salawat-test', uuid: OTHER }], /another database/], [[...both(), { name: 'x', uuid: OTHER }], /another database/],
    [[both()[0]], /only one of its two databases/], [[both()[1]], /only one of its two databases/],
    [[both()[0], { ...both()[1], jurisdiction: undefined }], /not in the EU/], [[both()[0], both()[1], both()[1]], /another database/],
  ]) {
    const c = cloudflare(t, { databases });
    await assert.rejects(c.start('open'), why);
    assert.deepEqual(c.done.slice(0), []);
  }
});

test('with any Worker in the account but its own, it stops before it changes anything, and does not say which', async (t) => {
  for (const workers of [['made-up-worker'], ['salawat-private-test', 'made-up-worker'], ['salawat-private-test-main']]) {
    for (const what of ['open', 'closed', 'restore']) {
      const c = cloudflare(t, { databases: both(), workers });
      await assert.rejects(c.start(what, { time: '2027-01-31T10:00:00Z' }), (error) => /another Worker/.test(error.message) && !error.message.includes('made-up'));
      assert.deepEqual([c.done.slice(0), c.lines], [[], []]);
    }
  }
  await cloudflare(t, { databases: both(), workers: ['salawat-private-test'] }).start('open');
});

test('a restore first closes the site, touches only the main database, and leaves the site closed', async (t) => {
  const c = cloudflare(t, { databases: both() });
  await c.start('restore', { time: '2027-01-31T10:00:00Z' });
  const names = c.done.map(([what, more]) => [what.split(' --')[0], more]);
  assert.deepEqual(names.filter(([what]) => ['deploy', 'restore'].includes(what)), [['deploy', 'OPEN:no'], ['restore', ID]]);
  assert.equal(c.done.find(([what]) => what === 'restore')[2], `timestamp=${encodeURIComponent('2027-01-31T10:00:00.000Z')}`);
  assert.deepEqual(names.slice(-2), [['d1 migrations apply', 'DB'], ['d1 migrations apply', 'JOURNAL']], 'what was added since is added again');
  assert.match(c.lines.join('\n'), /made-up-bookmark/);
  assert.match(c.lines.at(-1), /closed.*delete-again/s);
});

test('a restore needs a time of the last 7 days, with its zone, and a site that is there', async (t) => {
  for (const time of ['', 'yesterday', '2027-01-31', '2027-01-31T10:00', '2027-01-31T12:01:00Z', '2027-01-24T11:59:00Z']) {
    const c = cloudflare(t, { databases: both() });
    await assert.rejects(c.start('restore', { time }), /time/, time);
    assert.deepEqual(c.done.slice(0), []);
  }
  await assert.rejects(cloudflare(t).start('restore', { time: '2027-01-31T10:00:00Z' }), /nothing to restore/);
});

test('without the key, the account or a long code it stops with a plain message', async (t) => {
  const c = cloudflare(t);
  for (const name of Object.keys(KEYS)) await assert.rejects(c.start('open', { env: { ...KEYS, [name]: '' } }), new RegExp(`${name} is not set`));
  for (const code of ['x'.repeat(21), `${'x'.repeat(22)} `, `${'x'.repeat(10)} ${'x'.repeat(12)}`]) await assert.rejects(c.start('open', { env: { ...KEYS, SITE_CODE: code } }), /SITE_CODE/);
  await assert.rejects(c.start('delete'), /open, closed or restore/);
  assert.deepEqual(c.done.slice(0), []);
});

test('a site that lets somebody in without the code, or has preview addresses, is told as a failure', async (t) => {
  await assert.rejects(cloudflare(t, { databases: both(), site: { '/index.html': 200 } }).start('open'), /without the code.*delete the Worker/s);
  await assert.rejects(cloudflare(t, { databases: both(), previews: true }).start('open'), /preview addresses/);
});

test('neither the address of the site, the code nor the account is ever shown', async (t) => {
  for (const failing of ['', 'deploy', 'migrations']) {
    const c = cloudflare(t, { databases: both(), failing });
    const error = await c.start('open').then(() => '', (e) => e.message);
    if (failing) assert.match(error, /a reason/);
    const all = c.lines.filter((l) => !l.startsWith('::add-mask::')).join('\n') + error;
    for (const hidden of ['made-up-place', 'made-up-code', 'made-up-account', 'made-up-token']) assert.ok(!all.includes(hidden), `${failing}: ${all}`);
    assert.equal(c.lines[0], '::add-mask::made-up-place');
  }
});

// ---- The workflow
const text = readFileSync(join(ROOT, '.github/workflows/test-site.yml'), 'utf8').replace(/^\s*#.*\n/gm, '');
const steps = text.split(/^ {6}- /m).slice(1);

test('the workflow starts only by hand, on main, in its own environment, and has no rights', () => {
  assert.deepEqual([...text.split(/^jobs:/m)[0].matchAll(/^ {2}([a-z_-]+):/gm)].map((m) => m[1]), ['workflow_dispatch', 'group', 'cancel-in-progress']);
  assert.match(text, /^permissions: \{\}$/m);
  assert.match(text, /^ {4}if: github\.ref == 'refs\/heads\/main'$/m);
  assert.match(text, /^ {4}environment: test-site$/m);
  assert.match(text, /^ {4}permissions:\n {6}contents: read\n {4}\S/m);
  assert.match(text, /cancel-in-progress: false/);
  assert.equal(text.split(': write').length, 1);
});

test('the key is given to one step only, and no value is put into a command', () => {
  const keyed = steps.filter((s) => s.includes('secrets.'));
  assert.equal(keyed.length, 1);
  assert.deepEqual([...keyed[0].matchAll(/secrets\.(\w+)/g)].map((m) => m[1]).sort(), ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_TEST_SITE_API_TOKEN', 'SITE_CODE']);
  for (const step of steps) assert.doesNotMatch(/run: [\s\S]*/.exec(step)?.[0] ?? '', /\$\{\{/);
  assert.ok(steps.filter((s) => s.includes('npm ci')).every((s) => s.includes('--ignore-scripts')));
  assert.ok(steps.filter((s) => s.includes('uses:')).every((s) => /uses: [\w/-]+@[0-9a-f]{40}/.test(s)));
});
