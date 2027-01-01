// Count, and what is held on the device, in a real browser against the real handlers (#106, PR 2). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { dump } from '../db/lib/database.mjs';
import { findBrowser } from '../client/lib/chromium.mjs';
import { NOW, buildApp, chrome, deviceClock, only, serve, until } from './lib/page.mjs';

const HOUR = 3_600_000;
const SUBMISSIONS = '/v1/submissions';
const TAP = 'Tap to count one';
const binary = findBrowser();

test('Count', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });
  /** Opens Count with a device clock that agrees with the server. */
  const page = (name, run, before = '') => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    s.ledger = () => dump(s.sqlite).ledger.map((r) => [r.units, r.source]);
    const p = await browser.open(`${s.url}/#count`, { before: deviceClock(NOW) + before });
    await p.find('button', TAP);
    await p.shows('Not submitted');
    p.quiet = () => until(async () => !(await p.text()).includes('Sending…'), 'sending to end');
    /** Time passes for the device, the server or both; then the person looks at the app again. */
    p.pass = async (ms, { device = true, server = true } = {}) => {
      await p.quiet(); // or this look only joins what is being sent
      if (server) s.clock.now += ms;
      if (device) await p.moveClock(ms);
      await p.lookAway();
      await p.lookBack();
    };
    p.enter = async (number, press = {}) => {
      await p.click('textbox', 'How many?');
      await p.type(String(number));
      await p.click('button', 'Submit this number', press);
    };
    await run(p, s);
  });
  const notSubmitted = (n) => new RegExp(`Not submitted\\s+${n}\\s`);
  const savedToday = (n) => new RegExp(`Saved today\\s+${n}\\s`);

  await Promise.all([
    page('taps stay on the device until Submit, also when the page is closed; then the total of the server rises', async (p, s) => {
      await p.click('button', TAP, { times: 3 });
      await p.shows(notSubmitted(3));
      await p.shows(savedToday(0));
      await p.click('button', 'Remove one');
      await p.shows(notSubmitted(2));
      assert.deepEqual(s.ledger(), []);
      await p.reload();
      await p.shows(notSubmitted(2));
      await p.click('link', 'Home');
      await p.shows('2 not submitted.');
      await p.click('link', 'Review and submit');
      await p.click('button', 'Submit 2');
      await p.shows(savedToday(2));
      await p.shows(notSubmitted(0));
      await p.shows('Everything submitted is saved.');
      assert.deepEqual(s.ledger(), [[2, 'TAP']]);
      assert.deepEqual(p.said, []);
    }),

    page('50 taps with no pause are 50', async (p) => {
      await p.click('button', TAP, { times: 50 });
      await p.shows(notSubmitted(50));
    }),

    page('a typed number is submitted at once and leaves the tapped count alone', async (p, s) => {
      await p.click('button', TAP, { times: 2 });
      await p.shows(notSubmitted(2));
      await p.enter(33);
      await p.shows(savedToday(33));
      await p.shows(notSubmitted(2));
      assert.equal(await p.evaluate('document.querySelector("input").value'), '');
      await p.enter(33);
      await p.shows(savedToday(66));
      assert.deepEqual(s.ledger(), [[33, 'MANUAL'], [33, 'MANUAL']]);
    }),

    page('a double press or a held key makes one entry, and a held key counts one tap', async (p, s) => {
      await p.enter(5, { times: 2, double: true });
      await p.shows(savedToday(5));
      assert.doesNotMatch(await p.text(), /whole number/);
      await p.click('textbox', 'How many?');
      await p.type('6');
      await p.key('Enter', { autoRepeat: false });
      for (let i = 0; i < 5; i += 1) await p.key('Enter', { autoRepeat: true });
      await p.shows(savedToday(11));
      for (let i = 0; i < 5; i += 1) await p.key('Enter', { autoRepeat: true }); // still held when the field is empty again
      assert.doesNotMatch(await p.text(), /whole number/);
      await p.evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent === '${TAP}').focus()`);
      await p.key('Enter');
      for (let i = 0; i < 5; i += 1) await p.key('Enter', { autoRepeat: true });
      await p.shows(notSubmitted(1));
      await p.click('button', 'Submit 1', { times: 2, double: true });
      await p.shows(savedToday(12));
      assert.deepEqual(s.ledger().map(([units]) => units), [5, 6, 1]);
    }),

    page('a number pressed twice while the device is slow is stored once', async (p, s) => {
      await p.evaluate('{ const p = IDBDatabase.prototype; const real = p.transaction; p.transaction = function slow(...a) { const end = performance.now() + 150; while (performance.now() < end); return real.apply(this, a); }; }');
      await p.enter(5, { times: 2 });
      await p.shows(savedToday(5));
      await p.shows('Everything submitted is saved.');
      assert.deepEqual(s.ledger(), [[5, 'MANUAL']]);
    }),

    page('a number pressed again just after it is stored, before the field is drawn empty, is one entry', async (p, s) => {
      await p.shows('Everything submitted is saved.');
      await p.quiet();
      // Presses again in each of the 30 steps after the app is told that it is stored. The page is drawn only after them.
      await p.evaluate(`{ globalThis.pressed = []; let armed = true; const { set } = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
        Object.defineProperty(IDBTransaction.prototype, 'oncomplete', { set(done) { set.call(this, async (event) => {
          done(event);
          if (!armed) return;
          armed = false;
          for (let i = 0; i < 30; i += 1) { await null; pressed.push(document.querySelector('input').value); document.querySelector('form').requestSubmit(); }
        }); } }); } true`);
      await p.enter(5);
      await p.shows('Everything submitted is saved.');
      await p.shows(savedToday(5));
      await p.quiet();
      assert.deepEqual(await p.evaluate('pressed'), Array(30).fill('5'));
      assert.deepEqual(s.ledger(), [[5, 'MANUAL']]);
      await p.enter(5);
      await p.shows(savedToday(10)); // the same number typed anew is a new entry
      assert.deepEqual(s.ledger(), [[5, 'MANUAL'], [5, 'MANUAL']]);
    }),

    page('a number changed while the one before is being stored is kept, and each is submitted once', async (p, s) => {
      await p.shows('Everything submitted is saved.');
      await p.quiet();
      // What is stored from hold() on is told to the app only after its release().
      await p.evaluate("{ globalThis.gate = Promise.resolve(); globalThis.hold = () => { let open; gate = new Promise((go) => { open = go; }); return open; }; Object.defineProperty(IDBTransaction.prototype, 'oncomplete', { set(done) { const mine = gate; this.addEventListener('complete', () => mine.then(done)); } }); } true");
      const value = () => p.evaluate('document.querySelector("input").value');
      await p.evaluate('globalThis.first = hold(); 0');
      await p.enter(3);
      await p.click('textbox', 'How many?');
      await p.type('5');
      assert.equal(await value(), '35');
      await p.evaluate('globalThis.second = hold(); 0');
      await p.click('button', 'Submit this number');
      await p.evaluate('first()');
      await p.shows('3 waiting to be saved');
      assert.equal(await value(), '35');
      await p.click('button', 'Submit this number');
      await p.evaluate('second()');
      await p.shows(savedToday(38));
      await until(async () => (await value()) === '', 'the field to be empty');
      await p.shows('Everything submitted is saved.');
      await p.quiet();
      await p.evaluate('globalThis.first = hold(); 0');
      await p.enter(4);
      await p.click('textbox', 'How many?');
      await p.type('7');
      await p.evaluate('first()');
      await p.shows(savedToday(42));
      assert.equal(await value(), '47'); // not submitted yet, so not taken away
      assert.deepEqual(s.ledger(), [[3, 'MANUAL'], [35, 'MANUAL'], [4, 'MANUAL']]);
      assert.deepEqual(p.said, []);
    }),

    page('Submit and Remove one do nothing when there is nothing, and keep the focus', async (p, s) => {
      await p.click('button', TAP);
      await p.shows(notSubmitted(1));
      await p.click('button', 'Remove one');
      await p.shows(notSubmitted(0));
      assert.equal(await p.evaluate('document.activeElement.textContent'), 'Remove one');
      assert.equal((await p.find('button', 'Submit')).disabled, true);
      await p.evaluate('globalThis.asked = 0; { const real = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function count(...a) { asked += 1; return real.apply(this, a); }; }');
      // The app itself may still be looking after it opened: wait until it has been quiet for a while.
      await until(() => p.evaluate('new Promise((resolve) => { const before = asked; setTimeout(() => resolve(asked === before), 300); })'), 'the app to be quiet');
      await p.evaluate('asked = 0');
      await p.click('button', 'Submit');
      await p.click('button', 'Remove one');
      assert.equal(await p.evaluate('asked'), 0);
      assert.deepEqual(s.ledger(), []);
    }),

    page('a number that is not right is refused with the reason, and stays in the field', async (p, s) => {
      for (const wrong of ['0', '1.5', 'ten', '1001']) {
        await p.click('textbox', 'How many?');
        await p.evaluate('document.querySelector("input").select()');
        await p.type(wrong);
        await p.click('button', 'Submit this number');
        await p.shows('Enter a whole number from 1 to 1,000.');
        assert.equal(await p.evaluate('document.querySelector("input").value'), wrong);
        assert.equal((await p.find('textbox', 'How many?')).invalid, 'true');
      }
      assert.deepEqual(s.ledger(), []);
    }),

    page('offline: it is kept, nothing rises, and it is sent once when back online', async (p, s) => {
      await p.shows(savedToday(0)); // read while still online, or there is nothing to compare with afterwards
      await p.offline(true);
      await p.enter(7);
      await p.shows('7 waiting to be saved.');
      await p.shows('Offline');
      await p.shows(/Submitted, not saved\s+7/);
      assert.match(await p.text(), savedToday(0));
      await p.offline(false);
      await p.shows(savedToday(7));
      await p.shows('Everything submitted is saved.');
      assert.deepEqual(s.ledger(), [[7, 'MANUAL']]);
    }),

    page('back online just as an attempt ends as offline: it is still sent', async (p, s) => {
      // Only once the number is submitted, or the look at what is waiting on opening can take the one offline answer.
      await p.evaluate(`addEventListener('submit', () => Object.defineProperty(navigator, 'onLine', { configurable: true, get() { queueMicrotask(() => { delete navigator.onLine; dispatchEvent(new Event('online')); }); return false; } }), { capture: true, once: true })`);
      await p.enter(7);
      await p.shows(savedToday(7));
      assert.deepEqual(s.ledger(), [[7, 'MANUAL']]);
    }),

    page('a lost answer: not shown as saved, tried again, and counted once, also after closing the page', async (p, s) => {
      await p.meet(SUBMISSIONS, 'lose the answer');
      await p.enter(8);
      await until(() => s.ledger().length === 1, 'the server to have it');
      await p.shows('8 waiting to be saved.');
      assert.doesNotMatch(await p.text(), /Everything submitted is saved./);
      await p.reload();
      await p.shows('8 waiting to be saved.');
      await p.shows('the app keeps trying'); // the attempt on opening has failed too, so only the wait can send it
      await p.meet(SUBMISSIONS, null);
      await p.shows('Everything submitted is saved.'); // by itself, after the wait
      await p.shows(savedToday(8));
      assert.deepEqual(s.ledger(), [[8, 'MANUAL']]);
    }),

    page('signed out: the count is kept and the person is told', async (p) => {
      await p.meet(SUBMISSIONS, { status: 401, body: { code: 'UNAUTHENTICATED', retryable: false, message: 'x' } });
      await p.enter(4);
      await p.shows('Sign in again to send it.');
      await p.shows('4 waiting to be saved.');
    }),

    page('the site has locked: the count is kept, the person is told to open the page again, and then it is sent once', async (p, s) => {
      await p.meet('/v1/*', { status: 401, body: { code: 'LOCKED', retryable: true, message: 'x' } });
      await p.enter(4);
      await p.shows('This site has locked.');
      await p.shows('Open the page again to send it.');
      await p.shows('4 waiting to be saved.');
      assert.doesNotMatch(await p.text(), /signed out|Sign in again/);
      await p.meet('/v1/*', null);
      await p.click('link', 'Open the page again');
      await until(() => s.ledger().length, 'the count to be saved');
      await p.pass(0);
      await p.quiet();
      assert.deepEqual(s.ledger(), [[4, 'MANUAL']]);
      assert.doesNotMatch(await p.text(), /has locked/);
    }),

    page('the site has locked and is opened in another tab: this one goes on by itself when it is looked at', async (p, s) => {
      await p.meet('/v1/*', { status: 401, body: { code: 'LOCKED', retryable: true, message: 'x' } });
      await p.enter(4);
      await p.shows('This site has locked.');
      await p.meet('/v1/*', null);
      await p.pass(0);
      await p.shows(savedToday(4));
      await until(async () => !/has locked/.test(await p.text()), 'the notice to go');
      assert.deepEqual(s.ledger(), [[4, 'MANUAL']]);
    }),

    page('a page of the host in place of an answer, over its limits: the count is kept and sent later, once', async (p, s) => {
      for (const status of [429, 503]) {
        await p.meet(SUBMISSIONS, { status, body: '<html>error code: 1027</html>' });
        await p.enter(4);
        await p.shows('It couldn’t be sent just now.');
        await p.meet(SUBMISSIONS, null);
        await p.pass(0);
        await p.shows('Everything submitted is saved.');
      }
      assert.deepEqual(s.ledger(), [[4, 'MANUAL'], [4, 'MANUAL']]);
    }),

    page('when the device cannot store, it says not saved and the number does not rise', async (p) => {
      await p.click('button', TAP);
      await p.shows(notSubmitted(1));
      await p.evaluate('{ const p = IDBDatabase.prototype; globalThis.real = p.transaction; p.transaction = () => { throw new DOMException("full", "QuotaExceededError"); }; }');
      await p.click('button', TAP);
      await p.shows('Not saved. This device couldn’t keep your count.');
      assert.doesNotMatch(await p.text(), notSubmitted('\\d+'));
      await p.enter(5);
      assert.equal(await p.evaluate('document.querySelector("input").value'), '5');
      await p.evaluate('IDBDatabase.prototype.transaction = real');
      await p.click('button', 'Try again');
      await p.shows(notSubmitted(1));
      assert.doesNotMatch(await p.text(), /Not saved\./);
    }),

    page('when the device fails while sending, no number is shown; once it can store again, what waits is sent', async (p, s) => {
      await p.meet(SUBMISSIONS, 'lose the answer');
      await p.enter(8);
      await p.shows('the app keeps trying');
      await p.evaluate('{ const p = IDBDatabase.prototype; globalThis.real = p.transaction; p.transaction = () => { throw new DOMException("full", "QuotaExceededError"); }; }');
      await p.shows('Not saved. This device couldn’t keep your count.'); // the next attempt, after the wait
      assert.doesNotMatch(await p.text(), notSubmitted('\\d+'));
      await p.meet(SUBMISSIONS, null);
      await p.evaluate('IDBDatabase.prototype.transaction = real');
      await p.click('button', TAP);
      await p.shows('Everything submitted is saved.');
      await p.shows(notSubmitted(1));
      assert.deepEqual(s.ledger(), [[8, 'MANUAL']]);
    }),

    page('an answer that never comes counts as failed after a while, and the count is sent again', async (p, s) => {
      await p.evaluate(`{ const [real, wait] = [fetch, AbortSignal.timeout.bind(AbortSignal)]; let first = true; AbortSignal.timeout = (ms) => wait(ms / 20);
        globalThis.fetch = (url, more) => { if (!first || !String(url).includes('submissions')) return real(url, more); first = false; return new Promise((_, no) => { more.signal?.addEventListener('abort', () => no(more.signal.reason)); }); }; }`);
      await p.enter(6);
      await p.shows('the app keeps trying');
      await p.shows(savedToday(6));
      assert.deepEqual(s.ledger(), [[6, 'MANUAL']]);
    }),

    page('the reminder comes by itself while the app stays open', async (p) => {
      await p.shows('Everything submitted is saved.');
      await p.click('button', TAP);
      await p.shows('Counted less than an hour ago.');
      await p.moveClock(12 * HOUR);
      await p.shows('Submit it soon');
    }, "{ const real = setInterval; globalThis.setInterval = (work, ms) => real(work, ms === 60_000 ? 300 : ms); }"),

    page('the age of a count not submitted is shown, with a reminder, and that clearing the browser loses it', async (p) => {
      await p.shows('Clearing this browser’s data loses it.');
      await p.click('button', TAP);
      await p.shows('Counted less than an hour ago.');
      await p.pass(5 * HOUR);
      await p.shows('Counted 5 hours ago.');
      assert.doesNotMatch(await p.text(), /Submit it soon/);
      await p.pass(7 * HOUR);
      await p.shows('Submit it soon: a count held too long can’t be accepted.');
    }),

    page('too old: it says it was not counted, and can be added to today or removed', async (p, s) => {
      await p.click('button', TAP, { times: 3 });
      await p.shows(notSubmitted(3));
      await p.pass(25 * HOUR);
      await p.shows('3 from 31 January 2027 not counted. It waited too long to be sent.');
      await p.click('button', 'Add 3 to today');
      await p.shows(savedToday(3));
      assert.deepEqual(s.ledger(), [[3, 'MANUAL']]);

      await p.click('button', TAP);
      await p.shows(notSubmitted(1));
      await p.pass(25 * HOUR);
      await p.click('button', 'Remove 1');
      await p.click('button', 'Keep it');
      await p.shows('1 from 1 February 2027 not counted.');
      await p.click('button', 'Remove 1');
      await p.click('button', 'Remove');
      await until(async () => !(await p.text()).includes('not counted'), 'it to be gone');
      assert.equal(await p.evaluate('document.activeElement.textContent'), 'On this device');
      assert.equal(s.ledger().length, 1);
    }),

    page('a clock set back: refused with the reason, and can be added to today', async (p, s) => {
      await p.offline(true);
      await p.enter(6);
      await p.shows('6 waiting');
      await p.moveClock(-HOUR);
      await p.offline(false);
      await p.shows('6 from 31 January 2027 not counted. Check the date and time of your device.');
      await p.click('button', 'Add 6 to today');
      await p.shows(savedToday(6));
      assert.deepEqual(s.ledger(), [[6, 'MANUAL']]);
    }),

    page('refused for another reason: it can only be removed', async (p) => {
      await p.meet(SUBMISSIONS, { status: 409, body: { code: 'OP_CONFLICT', retryable: false, message: 'x' } });
      await p.enter(6);
      await p.shows('couldn’t be saved and won’t be tried again');
      assert.ok(!(await p.tree()).some((n) => n.role === 'button' && n.name.startsWith('Add')));
      await p.find('button', 'Remove 6');
    }),

    page('if the button of the question has gone meanwhile, the focus goes to the heading', async (p) => {
      await p.meet(SUBMISSIONS, { status: 409, body: { code: 'OP_CONFLICT', retryable: false, message: 'x' } });
      await p.enter(6);
      await p.click('button', 'Remove 6');
      await p.find('button', 'Keep it');
      await p.evaluate("IDBDatabase.prototype.transaction = () => { throw new DOMException('broken', 'UnknownError'); }; 0");
      await p.lookAway();
      await p.lookBack();
      await p.evaluate("new Promise((go) => { const look = () => (document.querySelector('main .list li') ? setTimeout(look, 20) : go()); look(); })");
      await p.click('button', 'Keep it');
      await until(() => p.evaluate("document.activeElement === document.querySelector('h1')"), 'the focus to go to the heading');
    }),

    page('it may already be counted: checking, then unknown, never offered again', async (p, s) => {
      await p.meet(SUBMISSIONS, 'lose the answer');
      await p.enter(9);
      await until(() => s.ledger().length === 1, 'the server to have it');
      await p.pass(25 * HOUR);
      await p.shows('9 being checked. It may already be counted, so please don’t enter it again.');
      await p.shows(/Submitted, not saved\s+9\s/);
      // Nothing may get through before the time has passed: no retry, and no answer that is still on its way.
      await p.offline(true);
      await p.quiet();
      await p.meet(SUBMISSIONS, null);
      await p.pass(3 * HOUR);
      await p.offline(false);
      // By now it is February, so the list of this month can't show an entry of January.
      await p.shows('9 from 31 January 2027 may already be counted. This month’s list can’t show it. Please don’t enter it again unless you are sure it is missing.');
      assert.ok(!(await p.tree()).some((n) => n.role === 'button' && n.name.startsWith('Add')));
      assert.equal(s.ledger().length, 1);
      await p.click('button', 'Remove 9');
      await p.shows('If it was counted, it stays in your totals. If it wasn’t, it’s gone.');
      await p.click('button', 'Keep it');
      await until(() => p.evaluate("document.activeElement.textContent === 'Remove 9'"), 'the focus to go back');

      await p.meet(SUBMISSIONS, 'lose the answer');
      await p.enter(4);
      await until(() => s.ledger().length === 2, 'the server to have it');
      await p.offline(true);
      await p.quiet();
      await p.meet(SUBMISSIONS, null);
      await p.pass(30 * HOUR);
      await p.offline(false);
      await p.shows('4 from 1 February 2027 may already be counted. Look in History before you enter it again.');
      assert.equal(s.ledger().length, 2);
    }),

    page('a second tab of the same person: both send, and it is counted once', async (p, s) => {
      await p.offline(true);
      await p.enter(5);
      await p.shows('5 waiting');
      const other = await p.tab();
      await other.shows(savedToday(5));
      await p.offline(false);
      await p.shows('Everything submitted is saved.');
      assert.deepEqual(s.ledger(), [[5, 'MANUAL']]);
    }),
  ]);
});
