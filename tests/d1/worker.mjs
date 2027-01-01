// The private test site as it will run: the Worker, its files, both databases, the limiter and the timer in Cloudflare's own engine
// on this machine, opened in a real browser (#129). Nothing goes online. Run by `npm run test:d1`. Synthetic data only.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildApp, chrome, until } from '../app/lib/page.mjs';
import { findBrowser } from '../client/lib/chromium.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WRANGLER = join(ROOT, 'tools/deploy/node_modules/wrangler/bin/wrangler.js');
const CODE = 'made-up-code-for-the-tests';
const ENV = { ...process.env, CI: 'true', CLOUDFLARE_CF_FETCH_ENABLED: 'false', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' };
const freePort = () => new Promise((resolve) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

/** Starts the site with the settings of wrangler.jsonc. Only the folder of the built app is another one. */
async function start(t, dist, more = []) {
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  const common = ['--config', join(ROOT, 'src/site/wrangler.jsonc'), '--persist-to', join(dir, 'state')];
  for (const name of ['DB', 'JOURNAL']) execFileSync(process.execPath, [WRANGLER, 'd1', 'migrations', 'apply', name, '--local', ...common], { env: ENV, stdio: 'pipe' });
  writeFileSync(join(dir, 'secrets'), `SITE_CODE=${CODE}\n`);
  const port = await freePort();
  const child = spawn(process.execPath, [WRANGLER, 'dev', ...common, '--assets', dist, '--env-file', join(dir, 'secrets'), '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--test-scheduled', ...more], { env: ENV, detached: true });
  const closed = new Promise((resolve) => { child.on('close', resolve); });
  let said = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => { said += text; });
  t.after(async () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* it has already ended */ } await closed; rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  const url = `http://127.0.0.1:${port}`;
  await until(() => fetch(url).then((r) => r.status === 401, () => false), 'the site to start', 60_000).catch((error) => { throw new Error(`${error.message}\n${said}`); });
  return { url, lines: () => [...said.matchAll(/^.*(\{"event".*\}).*$/gm)].map(([, line]) => JSON.parse(line)), tick: () => fetch(`${url}/__scheduled?cron=*`) };
}

const binary = findBrowser();
test('the site in Cloudflare’s engine and a real browser', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)' }, async (t) => {
  const { dist, remove } = await buildApp();
  t.after(remove);
  const [site, browser] = await Promise.all([start(t, dist), chrome(binary)]);
  t.after(browser.close);
  const enter = async (p) => { await p.click('textbox', 'Code'); await p.type(CODE); await p.click('button', 'Open the test site'); };
  const open = async (person) => {
    const p = await browser.open(site.url);
    await p.shows('This is a private test');
    await enter(p);
    await p.click('link', 'Sign in to count');
    await p.click('link', /Sign in with Google/);
    await p.click('link', person);
    await p.click('checkbox', /18/);
    await p.click('checkbox', /I agree/);
    await p.click('button', 'Continue');
    await p.shows('You haven’t counted yet.');
    return p;
  };
  const count = async (p, n) => { await p.click('link', 'Count'); await p.click('textbox', 'How many?'); await p.type(String(n)); await p.click('button', 'Submit this number'); await p.shows(new RegExp(`Saved today\\s+${n}\\s`)); };

  const wrong = await browser.open(site.url);
  await wrong.click('textbox', 'Code');
  await wrong.type('something else');
  await wrong.click('button', 'Open the test site');
  await wrong.shows('That isn’t the code.');

  const [one, two] = [await open('Made-up person 1'), await open('Made-up person 2')];
  await count(one, 12);
  await count(two, 8);
  const ticked = await site.tick();
  assert.equal(ticked.status, 200, await ticked.text());
  await two.click('link', 'Home');
  await two.shows(/Salawat submitted by participants\s+20/);

  // Locked in the middle, and open again.
  await one.send('Network.deleteCookies', { name: '__Host-gate', url: site.url });
  await one.click('textbox', 'How many?');
  await one.type('5');
  await one.click('button', 'Submit this number');
  await one.shows('This site has locked.');
  await one.click('link', 'Open the page again');
  await enter(one);
  await until(async () => /17/.test(await one.text()), 'the total of 17');

  // More than the limit of two minutes, as a new one can start in between: some are refused, and what the server said is what is stored.
  const statuses = await one.evaluate(`(async () => {
    const { account } = await (await fetch('/v1/session')).json();
    const now = new Date().toISOString();
    return Promise.all(Array.from({ length: 130 }, () => fetch('/v1/submissions', { method: 'POST', headers: { 'content-type': 'application/json', 'x-account': account }, body: JSON.stringify({ op_id: crypto.randomUUID(), units: 1, source: 'TAP', claimed_occurred_at: now, sent_at: now }) }).then((r) => r.status)));
  })()`);
  const saved = statuses.filter((s) => s === 201).length;
  assert.ok(statuses.includes(429) && saved > 30 && statuses.every((s) => [201, 429].includes(s)), String(statuses));
  await one.reload();
  await until(async () => (await one.text()).includes(String(17 + saved)), `the total of ${17 + saved}`);

  await two.click('link', 'Account');
  await two.click('link', 'Delete account');
  await two.click('checkbox', /./);
  await two.click('button', 'Delete my account');
  await two.shows(/deleted/);
  assert.deepEqual([one, two].flatMap((p) => p.said).filter((line) => !/status of (401|404|410|429)/.test(line)), []);
  for (const line of site.lines()) assert.ok(Object.values(line).every((v) => typeof v === 'number' || /^[A-Z_]+$|^[a-z-]+$/.test(v)), JSON.stringify(line));
  assert.ok(site.lines().some((l) => l.event === 'submission') && !site.lines().some((l) => l.outcome === 'INTERNAL'));
});

test('counting without an account in Cloudflare’s engine and a real browser', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)' }, async (t) => {
  const { dist, remove } = await buildApp();
  t.after(remove);
  const [site, browser] = await Promise.all([start(t, dist, ['--var', 'COUNT_WITHOUT_ACCOUNT:on']), chrome(binary)]);
  t.after(browser.close);
  const p = await browser.open(site.url);
  await p.click('textbox', 'Code');
  await p.type(CODE);
  await p.click('button', 'Open the test site');
  await p.click('checkbox', /18/);
  await p.click('checkbox', /I agree/);
  await p.click('button', 'Start counting');
  await p.click('link', 'Count');
  for (const n of [200, 7]) { await p.click('textbox', 'How many?'); await p.type(String(n)); await p.click('button', 'Submit this number'); await p.find('button', `Undo ${n}`); }
  await p.click('button', 'Undo 7');
  await p.click('button', 'Undo it');
  await p.shows(/Saved today\s+200\s/);
  const ticked = await site.tick();
  assert.equal(ticked.status, 200, await ticked.text());
  // More than the limit of an address for two minutes: some are refused, and nothing says which address it was.
  const statuses = await p.evaluate("Promise.all(Array.from({ length: 250 }, () => fetch('/v1/additions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: crypto.randomUUID(), units: 1, tried_for: 0 }) }).then((r) => r.status)))");
  assert.ok(statuses.includes(429) && statuses.includes(201) && statuses.every((s) => [201, 429].includes(s)), String(statuses));
  await p.click('link', 'Home');
  await p.shows(/Your running total\s+200\s/);
  for (const line of site.lines()) assert.ok(Object.values(line).every((v) => typeof v === 'number' || /^[A-Z_]+$|^[a-z-]+$/.test(v)), JSON.stringify(line));
  assert.ok(site.lines().some((l) => l.event === 'undo' && l.outcome === 'UNDONE') && !site.lines().some((l) => l.outcome === 'INTERNAL'));
});
