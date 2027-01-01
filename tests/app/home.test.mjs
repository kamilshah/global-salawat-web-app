// The frame and Home in a real browser, against the real handlers (#106, PR 1). Local SQLite. Synthetic data only.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { CLIENT, PEOPLE } from '../../src/local/made-up-google.mjs';
import { NOW, buildApp, chrome, deviceClock, only, serve, until } from './lib/page.mjs';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const TOTALS = '*/v1/me/totals*';
const binary = findBrowser();
const skip = binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)';

/** Counts on the server as another device of the same person would. */
async function count(s, units, age = 0) {
  const response = await fetch(`${s.url}/v1/submissions`, { method: 'POST', headers: s.headers, body: JSON.stringify({ op_id: crypto.randomUUID(), units, source: 'MANUAL', claimed_occurred_at: new Date(s.clock.now - age).toISOString(), sent_at: new Date(s.clock.now).toISOString() }) });
  assert.equal(response.status, 201);
}
const today = (units, date) => new RegExp(`Today\\s+${units}\\s+Saved, ${date} `);

test('the frame and Home', { skip, concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });
  /** A test with its own server and database. */
  const page = (name, run) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    await run(s, (options) => browser.open(s.url, options));
  });

  await Promise.all([
    page('Home shows the totals of today and of a lifetime, as the server has them', async (s, open) => {
      await count(s, 7);
      await count(s, 1000, 9 * HOUR + 59 * MINUTE);
      s.clock.now += DAY;
      await count(s, 5);
      const p = await open();
      await p.shows(today('5', '1 February 2027'));
      await p.shows(/Your lifetime total\s+1,012/);
      await p.shows('Test version');
      assert.deepEqual(p.said, []);
    }),

    page('a person who has counted nothing sees 0 and what to do', async (s, open) => {
      const p = await open();
      await p.shows(/Today\s+0\s+You haven’t counted yet/);
      await p.click('link', 'Count Salawat');
      await p.find('heading', 'Count');
    }),

    page('totals that can’t be read are never shown as a number', async (s, open) => {
      await count(s, 7);
      const p = await open();
      await p.shows(today('7', '31 January 2027'));
      await p.block(TOTALS);
      await p.lookAway();
      await p.lookBack();
      await p.shows('can’t be loaded');
      assert.doesNotMatch(await p.text(), /Today|lifetime|\b[07]\b/);
      await p.block();
      await p.click('button', 'Try again');
      assert.equal(await p.evaluate('document.activeElement.textContent'), 'Home');
      await p.shows(today('7', '31 January 2027'));
    }),

    page('totals with a wrong shape are not shown either', async (s, open) => {
      const p = await open({ before: `const real = fetch; window.fetch = async (url, ...rest) => (String(url).includes('totals') ? new Response('{"lifetime_units":3,"days":[]}') : real(url, ...rest));` });
      await p.shows('can’t be loaded');
    }),

    page('coming back to the app reads the totals again', async (s, open) => {
      const p = await open();
      await p.shows(/Today\s+0/);
      await count(s, 9);
      await p.lookAway();
      await p.lookBack();
      await p.shows(today('9', '31 January 2027'));
      await count(s, 1);
      await p.evaluate("dispatchEvent(new Event('online'))");
      await p.shows(today('10', '31 January 2027'));
    }),

    page('after midnight in the zone of the account, today starts again without a reload', async (s, open) => {
      await count(s, 7);
      s.clock.now = Date.parse('2027-01-31T23:59:59.000Z');
      const p = await open();
      await p.shows(today('7', '31 January 2027'));
      s.clock.now += 2000;
      await p.shows(/Today\s+0\s+Saved, 1 February 2027/);
      await p.shows(/Your lifetime total\s+7/);
    }),

    page('a device that slept while the page was open reads the totals again', async (s, open) => {
      await count(s, 7);
      const p = await open();
      await p.shows(today('7', '31 January 2027'));
      s.clock.now += DAY;
      await p.evaluate('{ const real = Date.now; Date.now = () => real() + 86400000; }'); // the timers stood still, the clock did not
      await p.shows(/Today\s+0\s+Saved, 1 February 2027/);
    }),

    page('a page that was frozen, with its timers, reads the totals again', async (s, open) => {
      await count(s, 7);
      const p = await open();
      await p.shows(today('7', '31 January 2027'));
      s.clock.now += DAY;
      await p.evaluate('{ const [d, n] = [Date.now, performance.now.bind(performance)]; Date.now = () => d() + 86400000; performance.now = () => n() + 86400000; }');
      await p.shows(/Today\s+0\s+Saved, 1 February 2027/);
    }),

    page('a hidden page does not keep reading', async (s, open) => {
      const p = await open();
      await p.shows(/Today\s+0/);
      await p.lookAway();
      const reads = () => p.asked.filter((url) => url.includes('totals')).length;
      const before = reads();
      await p.evaluate('{ const real = Date.now; Date.now = () => real() + performance.now() * 100; }'); // looks like sleep at every look
      await p.evaluate('new Promise((resolve) => { setTimeout(resolve, 2500); })');
      assert.equal(reads(), before);
      await p.lookBack();
      await until(() => reads() > before, 'a read');
    }),

    page('the old number goes before the new one is read, and an old answer never replaces a newer one', async (s, open) => {
      await count(s, 7);
      // Holds back the answers to the totals until they are let go, in any order.
      const p = await open({ before: `{ const real = fetch; globalThis.held = []; globalThis.fetch = async (url, more) => { const answer = await real(url, more); if (globalThis.holding && String(url).includes('totals')) await new Promise((go) => { held.push(go); }); return answer; }; }` });
      await p.shows(today('7', '31 January 2027'));
      await p.evaluate('globalThis.holding = true');
      await p.lookAway();
      await p.lookBack();
      await p.shows('Loading your totals');
      assert.doesNotMatch(await p.text(), /\b7\b/);
      await until(() => p.evaluate('held.length === 1'), 'the first answer');
      await count(s, 2);
      await p.lookAway();
      await p.lookBack();
      await until(() => p.evaluate('held.length === 2'), 'the second answer');
      await p.evaluate('held[1]()');
      await p.shows(today('9', '31 January 2027'));
      await p.evaluate('held[0](); new Promise((resolve) => { setTimeout(resolve, 100); })');
      assert.match(await p.text(), today('9', '31 January 2027'));
    }),

    page('an answer that never comes counts as failed after a while, and is asked for again', async (s, open) => {
      const p = await open({ before: `{ const [real, wait] = [fetch, AbortSignal.timeout.bind(AbortSignal)]; let first = true; AbortSignal.timeout = (ms) => wait(ms / 20);
        globalThis.fetch = (url, more) => { if (!first || !String(url).includes('totals')) return real(url, more); first = false; return new Promise((_, no) => { more.signal.onabort = () => no(more.signal.reason); }); }; }` });
      await p.shows('can’t be loaded');
      await p.shows(/Today\s+0/); // by itself
    }),

    page('a page that the browser kept and shows again reads the totals', async (s, open) => {
      const p = await open();
      await p.shows(/Today\s+0/);
      await count(s, 9);
      await p.evaluate("dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))");
      await p.shows(today('9', '31 January 2027'));
    }),

    ...[-365, -1, 1, 365].map((days) => page(`a device clock that is ${days} days out does not change which day is today`, async (s, open) => {
      await count(s, 7);
      const p = await open({ before: deviceClock(NOW + days * DAY) });
      await p.shows(today('7', '31 January 2027'));
      assert.ok(Math.abs(await p.evaluate('Date.now()') - (NOW + days * DAY)) < MINUTE);
    })),

    page('the screens change the title and the focus, and the browser’s back button works', async (s, open) => {
      const p = await open();
      await p.find('heading', 'Home');
      assert.equal(await p.evaluate('document.title'), 'Home · Global Salawat');
      for (const name of ['Count', 'History']) {
        await p.click('link', name);
        await until(() => p.evaluate(`document.activeElement.tagName === 'H1' && document.activeElement.textContent === '${name}'`), `focus on ${name}`);
        assert.equal(await p.evaluate('document.title'), `${name} · Global Salawat`);
        assert.equal(await p.evaluate('document.querySelector("nav [aria-current=page]").textContent'), name);
      }
      await p.evaluate('history.back()');
      await p.find('heading', 'Count');
      await p.evaluate("location.hash = 'nothing-like-this'");
      await p.find('heading', 'Home');
    }),

    page('the artwork is the Owner’s image, unchanged, with its meaning as the description', async (s, open) => {
      const p = await open();
      const art = await p.find('image', /^The green dome and a minaret, with the Salawat in Arabic\. Meaning: O Allah, send prayers and peace upon our Master Muhammad, and upon his Family and his Companions$/);
      assert.ok(art);
      const src = await p.evaluate('document.querySelector("main img").src');
      assert.deepEqual(Buffer.from(await (await fetch(src)).arrayBuffer()), readFileSync(new URL('../../design/prototype/salawat.jpg', import.meta.url)));
    }),

    page('the page asks only its own address for anything, and logs nothing', async (s, open) => {
      const p = await open();
      await p.shows(/Today\s+0/);
      for (const name of ['Count', 'History', 'Home']) { await p.click('link', name); await p.find('heading', name); }
      assert.ok(p.asked.length > 4);
      for (const url of p.asked) assert.equal(new URL(url).origin, s.url);
      assert.deepEqual(p.said, []);
    }),
  ]);

  await only(t, 'the made-up Google is not part of the built app', async (t) => {
    const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));
    assert.ok(files.length >= 4);
    for (const file of files) for (const word of [CLIENT.clientId, CLIENT.clientSecret, PEOPLE[0].name, PEOPLE[0].sub, 'Made-up Google']) assert.ok(!readFileSync(file).includes(word), `${file} holds ${word}`);

    const asked = [];
    const bare = createServer((request, response) => {
      asked.push(`${request.method} ${request.url}`);
      if (request.url === '/v1/counting') return response.end('{"without_account":false}');
      if (request.url === '/v1/session') return response.writeHead(401).end('{"code":"UNAUTHENTICATED"}');
      const file = files.find((f) => f.endsWith(request.url === '/' ? 'index.html' : request.url));
      if (!file) return response.writeHead(404).end();
      return response.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.html') ? 'text/html' : 'image/jpeg').end(readFileSync(file));
    });
    await new Promise((resolve) => { bare.listen(0, '127.0.0.1', resolve); });
    t.after(() => { bare.closeAllConnections(); bare.close(); });
    const p = await browser.open(`http://127.0.0.1:${bare.address().port}`);
    await p.find('link', 'Sign in to count');
    assert.doesNotMatch(await p.text(), /Today|lifetime/);
    await until(() => asked.includes('GET /v1/total'), 'the total to be asked for'); // the words can be there a moment earlier
    assert.deepEqual(asked.filter((a) => a.includes('/v1/')), ['GET /v1/counting', 'GET /v1/session', 'GET /v1/total']);
  });

  await only(t, 'if the server can’t be reached at the start, the person can try again', async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    const p = await browser.open(s.url, { before: `if (!sessionStorage.once) { sessionStorage.once = 1; const real = fetch; window.fetch = (...a) => { window.fetch = real; return Promise.reject(new TypeError('Failed to fetch')); }; }` });
    await p.shows('can’t be reached');
    await p.click('button', 'Try again');
    await p.shows(/Today\s+0/);
    assert.equal(await p.evaluate('document.activeElement.textContent'), 'Home');
  });
});
