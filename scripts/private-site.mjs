#!/usr/bin/env node
// Puts the private test site online, open or closed, or puts its main database back to an earlier time: docs/engineering/TEST-SITE.md.
// Used by .github/workflows/test-site.yml, which only the Owner starts. (Node runs any file called test-… as a test, so this one is not.) The logs of this repository are public, so the address of the
// site, the code and the account are never shown.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const NAME = 'salawat-private-test';
const [MAIN, JOURNAL] = [`${NAME}-main`, `${NAME}-journal`];
const NEEDED = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'SITE_CODE'];
const CODE = /^[\x21-\x7e]{22,}$/;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/;
const KEPT = 7 * 86_400_000; // how far back D1 can go on the free plan
const TRIES = 24;

/**
 * what: 'open', 'closed' or 'restore', the last with a time. ask: fetch. run(...args): Cloudflare's tool. tell(line): the log.
 * It throws the reason if something is not as it should be.
 */
export async function testSite({ what, time = '', env, root, ask, run, tell, wait, now = Date.now() }) {
  for (const name of NEEDED) if (!env[name]) throw new Error(`${name} is not set in the GitHub environment "test-site": see docs/engineering/TEST-SITE.md`);
  if (!CODE.test(env.SITE_CODE)) throw new Error('SITE_CODE needs at least 22 characters, made at random, without spaces');
  if (!['open', 'closed', 'restore'].includes(what)) throw new Error('open, closed or restore');
  const back = TIME.test(time) ? Date.parse(time) : NaN;
  if (what === 'restore' && !(back <= now && back > now - KEPT)) throw new Error('a restore needs a time of the last 7 days, such as 2027-01-31T10:00:00Z');

  const { CLOUDFLARE_ACCOUNT_ID: account, SITE_CODE: code } = env;
  let hidden = [account, code, env.CLOUDFLARE_API_TOKEN];
  const hide = (text) => hidden.reduce((all, word) => all.replaceAll(word, '…'), text);
  async function api(path, body) {
    const response = await ask(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`, 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) });
    const { success, result, errors } = await response.json();
    if (!success) throw new Error(hide(`Cloudflare refused ${path.split('?')[0]}: ${errors?.map((e) => e.message).join('; ') || response.status}`));
    return result;
  }

  // First of all, before anything is changed: this key can change every Worker and every database of the account, so nothing else
  // may be there. The first page of the Workers is enough, as one other is.
  if ((await api('/workers/workers')).some((w) => w.name !== NAME)) throw new Error('there is another Worker in this Cloudflare account, and this key could change it. Nothing was changed. See docs/engineering/TEST-SITE.md');
  const there = await api('/d1/database?per_page=100');
  const own = [MAIN, JOURNAL].map((name) => there.find((d) => d.name === name));
  if (there.length !== own.filter(Boolean).length) throw new Error('there is another database in this Cloudflare account, and this key could change it. Nothing was changed. See docs/engineering/TEST-SITE.md');
  if (there.length === 1) throw new Error('only one of its two databases is there. Nothing was changed. See docs/engineering/TEST-SITE.md');
  if (what === 'restore' && !there.length) throw new Error('there is nothing to restore');
  for (const d of there) if ((await api(`/d1/database/${d.uuid}`)).jurisdiction !== 'eu') throw new Error(`the database ${d.name} is not in the EU. Nothing was changed`);

  const { subdomain } = await api('/workers/subdomain');
  hidden = [subdomain, ...hidden];
  tell(`::add-mask::${subdomain}`);
  const ids = [];
  for (const [i, name] of [MAIN, JOURNAL].entries()) ids.push((own[i] ?? await api('/d1/database', { name, jurisdiction: 'eu' })).uuid);

  const config = join(root, 'src/site/online.jsonc'); // next to the real one, as its paths start there
  const secrets = mkdtempSync(join(tmpdir(), 'site-'));
  const start = (...args) => {
    try {
      run(...args);
    } catch (error) {
      throw new Error(hide(`Cloudflare’s tool stopped at "${args[0]}": ${error.stdout ?? ''}\n${error.stderr ?? error.message}`));
    }
  };
  const prepare = () => { for (const name of ['DB', 'JOURNAL']) start('d1', 'migrations', 'apply', name, '--remote', '--config', config); };
  try {
    writeFileSync(config, readFileSync(join(root, 'src/site/wrangler.jsonc'), 'utf8').replace('MAIN_ID', ids[0]).replace('JOURNAL_ID', ids[1]));
    writeFileSync(join(secrets, 'secrets.json'), JSON.stringify({ SITE_CODE: code }), { mode: 0o600 });
    if (what !== 'restore') prepare();
    start('deploy', '--config', config, '--var', `OPEN:${what === 'open' ? 'yes' : 'no'}`, '--secrets-file', join(secrets, 'secrets.json'));
    tell('The site is uploaded. Now it is looked at from outside.');
    await look({ address: `https://${NAME}.${subdomain}.workers.dev`, code, open: what === 'open', ask, wait });
    if ((await api(`/workers/scripts/${NAME}/subdomain`)).previews_enabled) throw new Error('the site has preview addresses. Delete the Worker in Cloudflare');
    if (what === 'restore') {
      // Only the main database: the journal must keep who was deleted since.
      const { previous_bookmark: before } = await api(`/d1/database/${ids[0]}/time_travel/restore?${new URLSearchParams({ timestamp: new Date(back).toISOString() })}`, {});
      tell(`The main database is put back to ${new Date(back).toISOString()}. As it was before: bookmark ${before}`);
      prepare(); // what was added to the database since that time
    }
  } finally {
    rmSync(config, { force: true });
    rmSync(secrets, { recursive: true, force: true });
  }
  tell(what === 'restore' ? 'The site is closed. Wait for a new line "delete-again" with "DONE" in its logs before you open it: see docs/engineering/TEST-SITE.md'
    : `The site is online and ${what}, and nobody gets in without the code.`);
}

/** Looks from outside until the site answers as it should. A new address takes a while, so it is asked again, for up to two minutes. */
async function look({ address, code, open, ask, wait }) {
  let wrong;
  for (let i = 0; i < TRIES; i += 1) {
    if (i) await wait(5000);
    wrong = await check().catch(() => 'it can’t be reached');
    if (!wrong) return;
  }
  throw new Error(`the site is online, but ${wrong}. If that stays so, delete the Worker in Cloudflare`);

  async function check() {
    for (const path of ['/', '/index.html', '/v1/session', '/v1/total', '/made-up-google/auth']) {
      const { status } = await ask(`${address}${path}`, { redirect: 'manual' });
      if (status !== 401) return `${path} answers ${status} without the code`;
    }
    const entered = await ask(`${address}/gate`, { method: 'POST', body: new URLSearchParams({ code }), redirect: 'manual' });
    if (entered.status !== 303) return `the code gives ${entered.status}`;
    const said = await (await ask(`${address}/v1/total`, { headers: { cookie: entered.headers.get('set-cookie').split(';')[0] } })).json();
    return (open ? 'total' in said : said.code === 'CLOSED') ? '' : `it is not ${open ? 'open' : 'closed'}`;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const wrangler = join(root, 'tools/deploy/node_modules/wrangler/bin/wrangler.js');
  const { SITE_CODE, ...rest } = process.env; // the tool gets the code in a file only
  const run = (...args) => execFileSync(process.execPath, [wrangler, ...args], { cwd: root, env: { ...rest, CI: 'true', WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  testSite({ what: process.env.WHAT, time: process.env.TIME, env: process.env, root, ask: fetch, run, tell: console.log, wait: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }) })
    .catch((error) => { console.error(`Test site: ${error.message}`); process.exitCode = 1; });
}
