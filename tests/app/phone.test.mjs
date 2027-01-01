// Counting without an account, on the screens (#202, ADR-003), in a real browser against the real handlers. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { audit } from './lib/audit.mjs';
import { NOW, buildApp, chrome, deviceClock, only, serve, until } from './lib/page.mjs';

const HOUR = 3_600_000;
const TAP = 'Tap to count one';
const ADD = '/v1/additions';
const BREAK = "window.realOpen = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = () => { throw new DOMException('x', 'QuotaExceededError'); }";
const MEND = 'IDBDatabase.prototype.transaction = window.realOpen';
const NOT_KEPT = 'This phone couldn’t keep or read your numbers';
/** The answer to what is sent to this address waits until release() is called on the page. */
const hold = (path) => `window.realFetch = fetch; window.fetch = (url, ...more) => (String(url).endsWith('${path}') ? new Promise((done) => { window.release = () => done(realFetch(url, ...more)); }) : realFetch(url, ...more))`;
const binary = findBrowser();

test('Without an account', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });
  const page = (name, run, { agreed = true, on = true, at = 'count', look = {} } = {}) => only(t, name, async (t) => {
    const s = await serve(dist, { signedIn: false, withoutAccount: on });
    t.after(s.close);
    s.added = () => s.sqlite.prepare('SELECT units, undone FROM additions ORDER BY units').all().map((r) => [r.units, r.undone]);
    const p = await browser.open(`${s.url}/#${at}`, { before: deviceClock(NOW), ...look });
    p.agree = async () => { await p.click('checkbox', /18 or over/); await p.click('checkbox', /I agree/); await p.click('button', 'Start counting'); };
    p.pass = async (ms) => { s.clock.now += ms; await p.moveClock(ms); await p.lookAway(); await p.lookBack(); };
    p.enter = async (n) => { await p.click('textbox', 'How many?'); await p.type(String(n)); await p.click('button', 'Submit this number'); };
    if (agreed) await p.agree();
    await run(p, s);
    assert.deepEqual(p.said.filter((line) => !line.startsWith('Failed to load resource')), []);
  });
  const today = (n) => new RegExp(`Saved today\\s+${n}\\s`);

  await Promise.all([
    page('the first screen asks for both ticks, and nobody signs in', async (p, s) => {
      await p.shows('Welcome to Global Salawat');
      await p.shows('only on this phone');
      await p.shows('It appears once enough numbers have been submitted.');
      assert.ok(!/sign in/i.test(await p.text()));
      await p.click('button', 'Start counting');
      await p.shows('Tick the box if you are 18 or over.');
      await p.shows('Tick the box if you agree to this.');
      await p.click('checkbox', /18 or over/);
      await p.click('button', 'Start counting');
      await p.find('checkbox', /I agree/);
      assert.ok(!(await p.text()).includes(TAP));
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Start counting');
      await p.find('button', TAP);
      assert.deepEqual((await p.tree()).filter((n) => n.role === 'link' && ['Home', 'Count', 'About', 'Groups', 'History', 'Account'].includes(n.name)).map((n) => n.name), ['Home', 'Count', 'About']);
      await p.reload();
      await p.find('button', TAP); // not asked again
      assert.ok(!p.asked.some((url) => /session|sign-in|me\//.test(url)));
      assert.deepEqual(s.added(), []);
    }, { agreed: false }),

    page('taps and a typed number are added once submitted, and both numbers on the phone go up', async (p, s) => {
      await p.click('button', TAP, { times: 3 });
      await p.shows(/Not submitted\s+3\s/);
      assert.deepEqual(s.added(), []);
      await p.click('button', 'Submit 3');
      await p.shows(today(3));
      await p.enter(40);
      await p.shows(today(43));
      assert.deepEqual(s.added(), [[3, 0], [40, 0]]);
      await p.click('link', 'Home');
      await p.shows(/Today\s+43\s/);
      await p.shows(/Your running total\s+43\s/);
      await p.shows('Only on this phone.');
      await p.pass(24 * HOUR);
      await p.shows(/Today\s+0\s/);
      await p.shows(/Your running total\s+43\s/);
    }),

    page('a number is taken back after a question, and both numbers go down', async (p, s) => {
      await p.enter(40);
      await p.shows(today(40));
      await p.click('button', 'Undo 40');
      await p.click('button', 'Keep it');
      assert.deepEqual(s.added(), [[40, 0]]);
      await p.click('button', 'Undo 40');
      await p.click('button', 'Undo it');
      await p.shows('40 taken back.');
      await p.shows(today(0));
      assert.deepEqual(s.added(), [[40, 1]]);
    }),

    page('when the words have changed, the person is asked again, and can undo before that', async (p, s) => {
      await p.enter(40);
      await p.shows(today(40));
      await p.meet('/v1/counting', { status: 200, body: { without_account: true, test: true, words: 'draft-2', settings: { MAX_UNITS: 1000, RETRY_FOR: 24 * HOUR, FIRST_WAIT: 2000, LONGEST_WAIT: 60_000 } } });
      await p.reload();
      await p.find('button', 'Start counting');
      await p.meet('/v1/counting', null);
      await p.click('button', 'Undo 40');
      await p.click('button', 'Undo it');
      await p.shows('40 taken back.');
      assert.deepEqual(s.added(), [[40, 1]]);
      await p.agree();
      await p.shows(today(0));
    }),

    page('an undo without an answer says so, and can be tried again; too late is said too', async (p, s) => {
      await p.enter(40);
      await p.shows(today(40));
      await p.meet(`${ADD}/undo`, 'lose the answer');
      await p.click('button', 'Undo 40');
      await p.click('button', 'Undo it');
      await p.shows('No answer came');
      await p.shows(today(40));
      await p.meet(`${ADD}/undo`, null);
      await p.click('button', 'Undo 40');
      await p.click('button', 'Undo it');
      await p.shows(today(0));
      await p.enter(7);
      await p.shows(today(7));
      s.sqlite.exec('DELETE FROM additions');
      await p.click('button', 'Undo 7');
      await p.click('button', 'Undo it');
      await p.shows('can no longer be undone');
      await p.shows(today(7));
    }),

    page('a lost answer is made good by itself, and nothing is counted twice', async (p, s) => {
      await p.meet(ADD, 'lose the answer');
      await p.enter(40);
      await until(() => s.added().length === 1, 'the server to have it');
      await p.shows(/Submitted, not saved\s+40\s/);
      await p.meet(ADD, null);
      await p.pass(HOUR);
      await p.shows(today(40));
      assert.deepEqual(s.added(), [[40, 0]]);
    }),

    ...[['added to the total of the phone', 'Add 40 to my total only', 40], ['removed', 'Remove 40', 0]].map(([name, button, total]) => page(`what may have been counted is for the person to decide, and is never sent again: ${name}`, async (p, s) => {
      await p.meet(ADD, 'lose the answer');
      await p.enter(40);
      await until(() => s.added().length === 1, 'the server to have it');
      await p.shows('It couldn’t be sent just now.'); // the page knows that no answer came, so the rule can be lifted
      await p.offline(true);
      await p.meet(ADD, null);
      s.sqlite.exec('DELETE FROM additions');
      await p.pass(30 * HOUR);
      await p.shows('40 being checked.');
      await p.offline(false);
      await p.pass(1);
      await p.shows('40 from 31 January 2027 may already be counted.');
      await p.click('button', button);
      if (!total) await p.click('button', 'Remove');
      await p.shows('Everything submitted is saved.');
      await p.click('link', 'Home');
      await p.shows(new RegExp(`Your running total\\s+${total}\\s`));
      assert.deepEqual(s.added(), []);
    })),

    page('when the phone can’t store, it says so, and goes on once it can', async (p, s) => {
      await p.click('button', TAP, { times: 2 });
      await p.shows(/Not submitted\s+2\s/);
      await p.evaluate(BREAK);
      await p.click('button', TAP);
      await p.shows(NOT_KEPT);
      await p.evaluate(MEND);
      await p.click('button', 'Try again');
      await until(async () => !(await p.text()).includes(NOT_KEPT), 'the notice to go');
      await p.shows(/Not submitted\s+2\s/);
      assert.deepEqual(s.added(), []);
    }),

    page('a press that was not kept is still told when an answer comes in, until a press is kept', async (p) => {
      await p.evaluate(hold(ADD));
      await p.enter(40);
      await until(() => p.evaluate('Boolean(window.release)'), 'the number to be on its way');
      await p.evaluate(BREAK);
      await p.click('button', TAP);
      await p.shows(NOT_KEPT);
      await p.evaluate(MEND);
      await p.evaluate('release()');
      await p.shows(today(40));
      await p.pass(24 * HOUR);
      await p.shows(today(0)); // the phone has been read again
      await p.shows(NOT_KEPT);
      await p.click('button', TAP);
      await p.shows(/Not submitted\s+1\s/);
      assert.ok(!(await p.text()).includes(NOT_KEPT));
    }),

    page('a press that was not kept is still told when an undo that began before it is answered', async (p) => {
      await p.enter(40);
      await p.shows(today(40));
      await p.evaluate(hold('/undo'));
      await p.click('button', 'Undo 40');
      await p.click('button', 'Undo it');
      await until(() => p.evaluate('Boolean(window.release)'), 'the undo to be on its way');
      await p.evaluate(BREAK);
      await p.click('button', TAP);
      await p.shows(NOT_KEPT);
      await p.evaluate(MEND);
      await p.evaluate('release()');
      await p.shows('40 taken back.');
      await p.shows(NOT_KEPT);
      await p.click('button', TAP);
      await until(async () => !(await p.text()).includes(NOT_KEPT), 'the notice to go');
    }),

    page('a typed number that the phone can’t keep stays in the field', async (p, s) => {
      await p.find('button', TAP);
      await p.evaluate(BREAK);
      await p.enter(500);
      await p.shows(NOT_KEPT);
      assert.equal(await p.evaluate("document.querySelector('#units')?.value"), '500');
      await until(() => p.evaluate("(() => { const r = [...document.querySelectorAll('[role=alert]')].find((e) => e.textContent.includes('couldn’t keep')).getBoundingClientRect(); return r.top >= -1 && r.bottom <= innerHeight + 1; })()"), 'the notice to be in sight');
      await p.evaluate(MEND);
      await p.click('button', 'Submit this number');
      await p.shows(today(500));
      assert.ok(!(await p.text()).includes(NOT_KEPT));
      assert.deepEqual(s.added(), [[500, 0]]);
    }),

    page('while an undo is on its way the screen says so, and no other one is started', async (p, s) => {
      await p.enter(40);
      await p.shows(today(40));
      await p.enter(7);
      await p.shows(today(47));
      await p.evaluate(hold('/undo'));
      await p.click('button', 'Undo 40');
      await p.click('button', 'Undo it');
      await p.shows('Taking back 40…');
      await p.click('button', 'Undo 7');
      assert.ok(!(await p.tree()).some((n) => n.role === 'button' && n.name === 'Undo it'));
      await p.evaluate('release()');
      await p.shows('40 taken back.');
      assert.deepEqual(s.added(), [[7, 0], [40, 1]]);
    }),

    page('over the limit of the day it waits on the phone, and the screen says why', async (p) => {
      await p.meet(ADD, { status: 429, body: { code: 'DAY_FULL', retryable: true, message: 'x' } });
      await p.enter(40);
      await p.shows('The limit for today is reached');
      await p.shows(/Submitted, not saved\s+40\s/);
      await p.meet(ADD, null);
      await p.pass(HOUR);
      await p.shows(today(40));
    }),

    page('a number over the cap is not taken', async (p, s) => {
      await p.enter(1001);
      await p.shows('Enter a whole number from 1 to 1,000.');
      assert.deepEqual(s.added(), []);
    }),

    page('About: an old total is typed in, and the phone is cleared after a question', async (p, s) => {
      await p.enter(5);
      await p.shows(today(5));
      await p.click('link', 'About');
      await p.click('textbox', 'Your running total');
      await p.click('button', 'Save this total');
      await p.shows('Enter a whole number');
      await p.type('1200');
      await p.click('button', 'Save this total');
      await p.shows('Saved on this phone.');
      await p.click('link', 'Home');
      await p.shows(/Your running total\s+1,200\s/);
      await p.click('link', 'About');
      await p.click('button', 'Clear this phone');
      await p.click('button', 'Keep them');
      await p.click('button', 'Clear this phone');
      await p.click('button', 'Clear');
      await p.shows('Welcome to Global Salawat');
      assert.equal(await p.evaluate("indexedDB.databases().then((all) => new Promise((resolve) => { const o = indexedDB.open('global-salawat-phone'); o.onsuccess = () => { const r = o.result.transaction('counts').objectStore('counts').count(); r.onsuccess = () => resolve(r.result); }; }))"), 0);
      assert.deepEqual(s.added(), [[5, 0]]);
      await p.agree();
      await p.click('link', 'Home');
      await p.shows(/Your running total\s+0\s/);
    }),

    page('where it is off, the app asks to sign in as before', async (p) => {
      await p.find('link', 'Sign in to count');
      assert.ok(!(await p.text()).includes('only on this phone'));
    }, { agreed: false, on: false, at: 'welcome' }),

    page('the shared total says once a day', async (p) => {
      await p.enter(900);
      await p.shows(today(900));
      await p.click('link', 'Home');
      await p.shows('No public figure yet. It appears once enough numbers have been submitted.');
      assert.ok(!(await p.text()).includes('enough people'));
      await p.meet('/v1/total', { status: 200, body: { total: 1200 } });
      await p.reload();
      await p.shows('1,200');
      await p.shows('at most once a day');
    }),

    ...[{}, { dark: true, width: 320 }].map((look) => page(`every screen can be read and pressed: ${JSON.stringify(look)}`, async (p) => {
      const sound = async () => assert.deepEqual(await p.evaluate(`(${audit})()`), []);
      await p.find('button', 'Start counting');
      await sound();
      await p.agree();
      await p.enter(40);
      await p.find('button', 'Undo 40');
      await sound();
      for (const name of ['Home', 'About']) { await p.click('link', name); await p.find('heading', name); await sound(); }
      await p.click('button', 'Clear this phone');
      await p.find('button', 'Keep them');
      await sound();
    }, { agreed: false, look })),
  ]);
});
