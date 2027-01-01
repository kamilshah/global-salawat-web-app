// The shared total on Welcome and Home, in a real browser (#121). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SITE_PUB_INTERVAL } from '../../src/local/test-values.mjs';
import { findBrowser } from '../client/lib/chromium.mjs';
import { audit, focus } from './lib/audit.mjs';
import { buildApp, chrome, only, serve, until } from './lib/page.mjs';

const TITLE = 'Salawat submitted by participants';
const NONE = 'No public figure yet. It appears once enough people have contributed.';
const FAILED = 'The public total can’t be loaded just now.';
const TOTAL = '/v1/total';
const binary = findBrowser();

test('The shared total', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  const page = (name, run, options = {}) => only(t, name, async (t) => {
    const lines = [];
    const s = await serve(dist, { signedIn: false, log: (line) => lines.push(line) });
    t.after(s.close);
    s.lines = lines;
    s.next = () => { s.clock.now += 1000; return s.batch(); };
    /** Somebody new, with their own browser, who signs in and types a number. */
    s.person = async (name, units) => {
      const p = await browser.open(s.url);
      await p.click('link', 'Sign in to count');
      await p.click('link', 'Sign in with Google');
      await p.click('link', name);
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await p.find('heading', 'Home');
      p.count = async (n, saved) => {
        await p.click('link', 'Count');
        await p.click('textbox', 'How many?');
        await p.type(String(n));
        await p.click('button', 'Submit this number');
        await p.shows(new RegExp(`Saved today\\s+${saved}\\s`));
      };
      await p.count(units, units);
      return p;
    };
    const p = await browser.open(s.url, options);
    await p.find('heading', TITLE);
    /** What the card says, without its title. */
    p.card = () => p.evaluate(`[...document.querySelectorAll('.card')].filter((c) => c.querySelector('h2').textContent === '${TITLE}').map((c) => c.innerText).join().split('\\n').slice(1).filter(Boolean).join(' | ')`);
    p.says = (words) => until(async () => (await p.card()).includes(words), words).catch(async (error) => { throw new Error(`${error.message}: ${await p.card()}`); });
    await run(p, s);
  });

  await Promise.all([
    page('two people count and a batch raises it: somebody signed out sees the number, and nothing before', async (p, s) => {
      await p.says(NONE);
      const one = await s.person('Made-up person 1', 700);
      assert.equal(await s.next(), 'NOT_YET');
      await s.person('Made-up person 2', 555);
      await p.reload();
      await p.says(NONE);
      assert.equal(await s.next(), 'PUBLISHED');
      await p.reload();
      await p.says('1,250');
      // The minutes are those of the test site's timer, so that the words can't stay behind when it is changed.
      assert.equal(await p.card(), `1,250 | Self-reported. Rounded, and updated at most every ${SITE_PUB_INTERVAL / 60_000} minutes.`);
      assert.doesNotMatch(await p.text(), /verified/i);
      await one.click('link', 'Home');
      await one.shows(/Salawat submitted by participants\s+1,250/);
      await one.shows(/Your lifetime total\s+700/);
      await one.count(40, 740);
      await one.click('link', 'Home');
      await one.shows(/Your lifetime total\s+740/);
      await one.shows(/Salawat submitted by participants\s+1,250/); // their own count alone never moves it
    }),

    page('when it can’t be loaded, everything else still works, and Try again does', async (p, s) => {
      await p.meet(TOTAL, { status: 503, body: { code: 'STORAGE_TRANSIENT' } });
      await p.reload();
      await p.says(FAILED);
      await p.click('button', 'Try again');
      await p.says(FAILED);
      await p.meet(TOTAL, null);
      await p.click('button', 'Try again');
      await p.says(NONE);
      assert.equal((await p.evaluate(`(${focus})()`)).name, TITLE); // the button has gone
      const one = await s.person('Made-up person 1', 5);
      await one.meet(TOTAL, { status: 200, body: { total: '5' } });
      await one.click('link', 'Home');
      await one.shows(FAILED);
      await one.shows(/Your lifetime total\s+5/);
      await one.count(2, 7);
    }),

    page('an answer that does not come from the server is never shown as the number', async (p) => {
      for (const [status, body] of [[200, {}], [200, { total: -1 }], [200, { total: 1.5 }], [200, { total: '7' }], [404, { total: 7 }], [200, null]]) {
        await p.meet(TOTAL, { status, body });
        await p.reload();
        await p.says(FAILED);
      }
    }),

    page('a slow answer delays nothing', async (p, s) => {
      const one = await s.person('Made-up person 1', 5);
      await one.evaluate(`{ const real = fetch; globalThis.fetch = (path, ...more) => (path === '${TOTAL}' ? new Promise(() => {}) : real(path, ...more)); }`);
      await one.click('link', 'Home');
      await one.shows('Loading the public total');
      await one.shows(/Your lifetime total\s+5/);
      await one.count(2, 7);
    }),

    page('an answer that never comes counts as failed after a while', async (p) => {
      await p.evaluate(`{ const wait = AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout = (ms) => wait(ms / 20);
        globalThis.fetch = (_, more) => new Promise((_, no) => { more.signal?.addEventListener('abort', () => no(more.signal.reason)); }); location.hash = 'signin'; }`);
      await p.find('heading', 'Sign in');
      await p.evaluate("location.hash = 'welcome'");
      await p.says('Loading the public total');
      await p.says(FAILED);
    }),

    page('it is asked for without saying who asks, and only when a screen opens', async (p, s) => {
      const one = await s.person('Made-up person 1', 5);
      const asked = () => one.asked.filter((url) => url.endsWith(TOTAL)).length;
      await one.evaluate(`{ const real = fetch; globalThis.sentWith = []; globalThis.fetch = (path, options) => { if (path === '${TOTAL}') sentWith.push([options.credentials, options.headers ?? null, options.cache]); return real(path, options); }; }`);
      const before = asked();
      await one.count(2, 7);
      assert.equal(asked(), before);
      await one.click('link', 'Home');
      await until(() => asked() === before + 1, 'the total to be asked for');
      assert.deepEqual(await one.evaluate('sentWith'), [[null, {}, 'no-store']]);
    }),

    ...[['in light', {}], ['in dark', { dark: true }], ['320 pixels wide', { width: 320, height: 640 }],
      ['at 200% text size, with wide letters', { before: 'addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; document.documentElement.style.letterSpacing = "0.05em"; });' }],
      ['on a wide screen', { width: 1200, height: 800 }],
    ].map(([name, options]) => page(`every state of the card ${name}: contrast, sizes, and nothing cut off`, async (p, s) => {
      const wrong = [];
      const look = async (where) => { for (const what of await p.evaluate(`(${audit})()`)) wrong.push(`${where}: ${what}`); };
      await p.says(NONE);
      await look('none');
      await p.meet(TOTAL, { status: 503, body: {} });
      await p.reload();
      await p.says(FAILED);
      await look('failed');
      await p.meet(TOTAL, { status: 200, body: { total: 9_007_199_254_740_990 } });
      await p.click('button', 'Try again');
      await p.says('9,007,199');
      await look('a very large number');
      await p.evaluate("globalThis.fetch = () => new Promise(() => {}); location.hash = 'signin'");
      await p.find('heading', 'Sign in');
      await p.evaluate("location.hash = 'welcome'");
      await p.says('Loading the public total');
      await look('loading');
      assert.deepEqual([wrong, s.lines.some((l) => l.event === 'public-total')], [[], true]);
    }, options)),
  ]);
});
