// Signing out while something is still on the device, and devices that people share, in a real browser with the made-up
// Google (#112, PR 4). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { dump } from '../db/lib/database.mjs';
import { findBrowser } from '../client/lib/chromium.mjs';
import { NOW, buildApp, chrome, deviceClock, only, serve, until } from './lib/page.mjs';

const TAP = 'Tap to count one';
const OUT = 'You are signed out.';
const TITLE = 'You have counts not saved';
const binary = findBrowser();
/** Everything the device holds, of anybody: [[account, what], ...]. */
const HELD = `Promise.all(['global-salawat', 'global-salawat-corrections'].map((name) => new Promise((resolve) => { const o = indexedDB.open(name, 1); o.onupgradeneeded = () => o.result.createObjectStore('counts', { keyPath: 'account' }); o.onsuccess = () => { const all = o.result.transaction('counts').objectStore('counts').getAll(); all.onsuccess = () => { o.result.close(); resolve(all.result); }; }; }))).then((r) => r.flat().map((x) => [x.account, x.items.map((i) => i.units)]))`;

test('Leaving', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** The made-up person is signed in and has tapped some, on the screen Account. */
  const page = (name, run, { taps = 3, before = '' } = {}) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    s.ledger = () => dump(s.sqlite).ledger.map((r) => r.units);
    s.sessions = () => s.sqlite.prepare('SELECT count(*) AS n FROM sessions').get().n;
    s.end = () => s.sqlite.exec('DELETE FROM sessions');
    const p = await browser.open(`${s.url}/#count`, { before: deviceClock(NOW) + before });
    Object.assign(p, {
      held: () => p.evaluate(HELD),
      heading: (name) => p.find('heading', name),
      go: async (link) => { await p.click('link', link); await p.heading(link); },
      tapped: (n) => p.shows(new RegExp(`Not submitted\\s+${n}\\s`)),
      signOut: async (button = 'Sign out') => { await p.go('Account'); await p.click('button', button); },
      back: async () => { await p.lookAway(); await p.lookBack(); },
      signInAgain: async () => { s.startSession(); await p.send('Network.setCookie', s.cookie); },
      closed: () => until(() => p.evaluate("!document.querySelector('dialog')"), 'the question to be gone'),
      /** Submits the 3, and takes 2 off with an answer as page.meet says. */
      async openCorrection(answer) {
        await p.click('button', 'Submit 3');
        await p.shows(/Saved today\s+3\s/);
        await p.click('link', 'History');
        await p.click('link', /^31 January/);
        await p.meet('/v1/corrections', answer);
        await p.click('button', /^Correct the entry of 3/);
        await p.type('2');
        await p.click('button', 'Continue');
        await p.click('button', 'Take 2 off');
        await p.shows('2 being taken off');
      },
      /** Signs in as another made-up person of Google, who is new. */
      async asAnother() {
        await p.click('link', 'Sign in to count');
        await p.click('link', 'Sign in with Google');
        await p.click('link', 'Made-up person 2');
        await p.click('checkbox', /18 or over/);
        await p.click('checkbox', /I agree/);
        await p.click('button', 'Continue');
        await p.heading('Home');
      },
    });
    await p.tapped(0);
    if (taps) await p.click('button', TAP, { times: taps });
    await p.tapped(taps);
    await run(p, s);
  });
  const enter = async (p, n) => { await p.click('textbox', 'How many?'); await p.type(String(n)); await p.click('button', 'Submit this number'); };

  await Promise.all([
    page('with nothing on the device, signing out asks nothing', async (p) => {
      await p.signOut();
      await p.shows(OUT);
    }, { taps: 0 }),

    page('signing out with counts asks first, and Cancel changes nothing', async (p, s) => {
      await p.meet('/v1/submissions', { status: 400, body: { code: 'VALIDATION_FAILED' } });
      await enter(p, 5);
      await p.shows('won’t be tried again');
      await p.meet('/v1/submissions', { status: 503, body: {} });
      await enter(p, 7);
      await p.shows('7 waiting to be saved.');
      for (const button of ['Sign out', 'Sign out on all devices']) {
        await p.signOut(button);
        await p.heading(TITLE);
        await p.shows('3 not submitted.');
        await p.shows('7 submitted, not saved yet.');
        await p.shows('5 could not be counted.');
        assert.equal((await p.tree()).filter((n) => n.role === 'button' && !n.disabled).map((n) => n.name).join(), 'Submit now,Keep for this account,Discard,Cancel');
        await p.click('button', 'Cancel');
        await p.closed();
        assert.equal(await p.evaluate('document.activeElement.textContent'), button);
        assert.equal(s.sessions(), 1);
        await p.go('Count');
      }
      await p.tapped(3);
    }),

    page('Submit now saves everything and then signs out', async (p, s) => {
      await p.signOut();
      await p.click('button', 'Submit now');
      await p.shows(OUT);
      assert.deepEqual([s.ledger(), s.sessions(), await p.held()], [[3], 0, []]);
    }),

    page('Submit now that can’t send says why, keeps everything and stays signed in', async (p, s) => {
      await p.signOut();
      await p.heading(TITLE);
      await p.offline(true);
      await p.click('button', 'Submit now');
      await p.shows('You are offline');
      assert.deepEqual([s.ledger(), s.sessions(), (await p.held()).map((h) => h[1])], [[], 1, [[3]]]);
      await p.meet('/v1/submissions', { status: 503, body: {} });
      await p.offline(false);
      await p.click('button', 'Submit now');
      await p.shows('Not everything could be saved');
      await p.click('button', 'Cancel');
      await p.go('Count');
      await p.shows('3 waiting to be saved.');
      assert.equal(s.sessions(), 1);
    }),

    page('Submit now does not sign out over a count that was refused', async (p, s) => {
      await p.meet('/v1/submissions', { status: 400, body: { code: 'VALIDATION_FAILED' } });
      await p.signOut();
      await p.click('button', 'Submit now');
      await p.shows('Some could not be counted');
      assert.equal(s.sessions(), 1);
      await p.click('button', 'Cancel');
      await p.go('Count');
      await p.shows('won’t be tried again');
    }),

    page('Cancel while Submit now is under way does not sign out', async (p, s) => {
      await p.signOut();
      await p.heading(TITLE);
      await p.evaluate("{ const real = fetch; globalThis.fetch = async (...a) => { const answer = await real(...a); if (String(a[0]).includes('submissions')) await new Promise((go) => { globalThis.letGo = go; }); return answer; }; }");
      await p.click('button', 'Submit now');
      await until(() => p.evaluate("typeof letGo === 'function'"), 'the answer to be held back');
      await p.click('button', 'Cancel');
      await p.closed();
      await p.evaluate('letGo()');
      await p.go('Count');
      await p.shows('Everything submitted is saved.');
      assert.deepEqual([s.ledger(), s.sessions()], [[3], 1]);
    }),

    page('Keep: the next person sees that something is there but not how much, and the same person finds it again', async (p, s) => {
      await p.signOut();
      await p.click('button', 'Keep for this account');
      await p.shows(OUT);
      assert.doesNotMatch(await p.text(), /\b3\b/);
      assert.deepEqual(await p.held(), [['made-up-person', [3]]]);
      await p.asAnother();
      await p.shows('Counts of another account are kept on this device.');
      assert.doesNotMatch(await p.text(), /\b3\b/);
      await p.go('Count');
      await p.tapped(0);
      await p.go('Home');
      await p.click('button', 'Discard them');
      await p.click('button', 'Keep them');
      await p.closed();
      assert.equal((await p.held()).length, 1);
      assert.deepEqual(s.ledger(), []);
      await p.signOut();
      await p.shows(OUT);
      await p.signInAgain();
      await p.reload();
      await p.shows('3 not submitted.');
      assert.doesNotMatch(await p.text(), /another account/);
    }),

    page('the next person can discard what another account left, after a question', async (p) => {
      await p.click('button', 'Submit 3');
      await p.shows(/Saved today\s+3\s/);
      await p.click('button', TAP);
      await p.tapped(1);
      await p.click('link', 'History');
      await p.click('link', /^31 January/);
      await p.meet('/v1/corrections', { status: 503, body: {} });
      await p.click('button', /^Correct the entry of 3/);
      await p.type('2');
      await p.click('button', 'Continue');
      await p.click('button', 'Take 2 off');
      await p.shows('2 being taken off');
      assert.equal((await p.held()).length, 2);
      await p.signOut();
      await p.shows('2 being taken off an entry.');
      await p.click('button', 'Keep for this account');
      await p.shows(OUT);
      await p.asAnother();
      await p.click('button', 'Discard them');
      await p.shows('can’t be brought back');
      await p.click('button', 'Discard');
      await p.closed();
      assert.doesNotMatch(await p.text(), /another account/);
      assert.equal(await p.evaluate('document.activeElement.textContent'), 'Home');
      assert.deepEqual(await p.held(), []);
    }),

    page('what another account left does not move under a finger when the totals arrive', async (p) => {
      await p.signOut();
      await p.click('button', 'Keep for this account');
      await p.shows(OUT);
      await p.asAnother();
      await p.shows('another account');
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "{ const real = fetch; globalThis.fetch = async (...a) => { if (String(a[0]).includes('totals')) await new Promise((go) => { globalThis.letGo = go; }); return real(...a); }; }" });
      await p.reload();
      await until(() => p.evaluate("typeof letGo === 'function'"), 'the totals to be held back');
      await p.shows('Loading your totals');
      await p.find('button', 'Discard them');
      const where = () => p.evaluate("(async () => { await document.querySelector('.art').decode(); return [...document.querySelectorAll('button')].find((b) => b.textContent === 'Discard them').getBoundingClientRect().top; })()");
      const before = await where();
      await p.evaluate('letGo()');
      await p.shows('You haven’t counted yet.');
      assert.equal(await where(), before);
    }),

    page('Submit now sends an unanswered correction again, and it is taken off once', async (p, s) => {
      await p.openCorrection('lose the answer');
      await p.signOut();
      await p.heading(TITLE);
      await p.click('button', 'Submit now');
      await p.shows('Not everything could be saved');
      await p.meet('', null);
      await p.click('button', 'Submit now');
      await p.shows(OUT);
      assert.deepEqual([s.ledger(), await p.held()], [[3, -2], []]);
    }),

    page('a correction that is refused at Submit now is told, not lost by signing out', async (p, s) => {
      await p.openCorrection({ status: 503, body: {} });
      await p.signOut();
      await p.heading(TITLE);
      await p.meet('/v1/corrections', { status: 422, body: { code: 'LIMIT_EXCEEDED' } });
      await p.click('button', 'Submit now');
      await p.shows('A correction was not saved. Cancel');
      assert.equal(s.sessions(), 1);
    }),

    page('Discard asks once more; then nothing is left on the device, and nothing was sent', async (p, s) => {
      await p.signOut();
      await p.click('button', 'Discard');
      await p.shows('may already have been saved');
      await p.click('button', 'Cancel');
      await p.closed();
      assert.deepEqual([(await p.held()).length, s.sessions()], [1, 1]);
      await p.signOut();
      await p.click('button', 'Discard');
      await p.click('button', 'Discard and sign out');
      await p.shows(OUT);
      assert.deepEqual([await p.held(), s.ledger(), s.sessions()], [[], [], 0]);
    }),

    ...[['Keep for this account'], ['Discard', 'Discard and sign out'], ['Submit now']].map((answers) => page(`once it signs out, there is no way back from ${answers.at(-1)}`, async (p, s) => {
      await p.signOut();
      await p.evaluate("{ const real = fetch; globalThis.fetch = async (...a) => { if (String(a[0]).includes('sign-out')) await new Promise((go) => { globalThis.letGo = go; }); return real(...a); }; }");
      for (const answer of answers) await p.click('button', answer);
      await until(() => p.evaluate("typeof letGo === 'function'"), 'the sign-out to be held back');
      await p.shows('Signing you out');
      assert.equal((await p.find('button', 'Cancel')).disabled, true);
      await p.click('button', 'Cancel');
      for (let i = 0; i < 3; i += 1) await p.key('Escape');
      await p.evaluate("document.querySelector('dialog').close()"); // as a browser does that closes it all the same
      await until(() => p.evaluate("document.querySelector('dialog')?.open"), 'the question to be there again');
      assert.equal(s.sessions(), 1);
      await p.evaluate('letGo()');
      await p.shows(OUT);
      assert.deepEqual([(await p.held()).length, s.ledger()], [answers[0] === 'Keep for this account' ? 1 : 0, answers[0] === 'Submit now' ? [3] : []]);
    })),

    page('Discard asks again if more was counted since in another tab', async (p, s) => {
      await p.signOut();
      await p.click('button', 'Discard');
      await p.find('button', 'Discard and sign out');
      const other = await p.tab();
      await other.click('button', TAP, { times: 2 });
      await other.shows(/Not submitted\s+5\s/);
      await p.click('button', 'Discard and sign out');
      await p.shows('has changed');
      await p.shows('5 not submitted.');
      assert.deepEqual([(await p.held()).length, s.sessions()], [1, 1]);
      await p.click('button', 'Discard');
      await p.click('button', 'Discard and sign out');
      await p.shows(OUT);
      assert.deepEqual([await p.held(), s.ledger()], [[], []]);
    }),

    page('Discard while the server can’t be reached: still signed in, and nothing is discarded', async (p, s) => {
      await p.signOut();
      await p.click('button', 'Discard');
      await p.find('button', 'Discard and sign out');
      await p.offline(true);
      await p.click('button', 'Discard and sign out');
      await p.shows('You are still signed in');
      assert.deepEqual([(await p.held()).length, s.sessions()], [1, 1]);
      await p.closed();
      assert.equal(await p.evaluate('document.activeElement.textContent'), 'Account');
    }),

    page('if the device can’t be read, signing out says so and does not pretend that nothing is there', async (p, s) => {
      await p.evaluate("IDBFactory.prototype.open = () => { throw new Error('no storage'); }; IDBDatabase.prototype.transaction = () => { throw new Error('no storage'); };");
      await p.signOut();
      await p.shows('This device can’t say what is waiting on it.');
      assert.equal(s.sessions(), 1);
      await p.click('button', 'Keep for this account');
      await p.shows(OUT);
    }),

    page('signed out in the middle: the app says so, keeps what is on the device, and saves it after signing in again', async (p, s) => {
      s.end();
      await p.back();
      await p.shows('You are signed out here.');
      await p.click('button', TAP);
      await p.tapped(4);
      await p.click('button', 'Submit 4');
      await p.shows('Sign in again to send it');
      await p.go('Home');
      await p.find('link', 'Sign in again');
      assert.doesNotMatch(await p.text(), /Your lifetime total/);
      await p.signInAgain(); // as in another tab
      await p.back();
      await p.shows(/Your lifetime total\s+4\s/);
      assert.doesNotMatch(await p.text(), /signed out here/);
      assert.deepEqual([s.ledger(), await p.held()], [[4], []]);
    }),

    page('Discard removes a correction too, and it stays as the server has it', async (p, s) => {
      await p.openCorrection({ status: 503, body: {} });
      await p.signOut();
      await p.click('button', 'Discard');
      await p.click('button', 'Discard and sign out');
      await p.shows(OUT);
      assert.deepEqual([await p.held(), s.ledger()], [[], [3, -2]]); // the server had it; only the answer was changed on the way
    }),

    page('signed in again in another tab: what waited is sent without anything being pressed', async (p, s) => {
      s.end();
      await p.back();
      await p.shows('You are signed out here.');
      await p.click('button', 'Submit 3');
      await p.shows('Sign in again to send it');
      await p.signInAgain();
      await p.go('History');
      await p.evaluate("dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))"); // only the totals are read again
      await until(() => s.ledger().length, 'the count to be sent');
      await p.go('Count');
      await p.shows('Everything submitted is saved.');
      assert.deepEqual(s.ledger(), [3]);
    }),

    page('signed out while sending: the app says so at once', async (p, s) => {
      s.end();
      await p.click('button', 'Submit 3');
      await p.shows('You are signed out here.');
      assert.deepEqual((await p.held()).map((h) => h[1]), [[3]]);
    }),

    page('if the device can’t discard, the app says so', async (p, s) => {
      const broken = "{ const real = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function (n, mode, o) { if (globalThis.broken && mode === 'readwrite') throw new Error('no storage'); return real.call(this, n, mode, o); }; }";
      await p.evaluate(broken);
      await p.signOut();
      await p.click('button', 'Discard');
      await p.find('button', 'Discard and sign out');
      await p.evaluate('globalThis.broken = true');
      await p.click('button', 'Discard and sign out');
      await p.shows('couldn’t discard your counts');
      assert.equal(s.sessions(), 0);
      assert.equal((await p.held()).length, 1);
      await p.asAnother();
      await p.evaluate(broken);
      await p.evaluate('globalThis.broken = true');
      await p.click('button', 'Discard them');
      await p.click('button', 'Discard');
      await p.shows('This device couldn’t discard them.');
      await p.shows('Counts of another account');
    }),
  ]);
});
