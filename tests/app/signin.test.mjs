// Signing in, signing up and signing out on the screens, in a real browser with the made-up Google (#112, PR 3). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { PEOPLE } from '../../src/local/made-up-google.mjs';
import { buildApp, chrome, only, serve, until } from './lib/page.mjs';

const MINUTE = 60_000;
const SIGN_UP = '/v1/sign-up';
const SIGN_OUT = '/v1/sign-out';
const [ONE, TWO] = PEOPLE.map((p) => p.name);
const binary = findBrowser();

test('Signing in', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** A browser that has never been here, on a server without anybody. */
  const page = (name, run, { signedIn = false, at = '' } = {}) => only(t, name, async (t) => {
    const s = await serve(dist, { signedIn });
    t.after(s.close);
    const rows = (table) => s.sqlite.prepare(`SELECT * FROM ${table}`).all();
    s.count = () => ['accounts', 'sign_in_identities', 'adult_confirmations', 'sessions', 'started_sign_ups'].map((name) => rows(name).length);
    s.zone = () => rows('accounts')[0].zone;
    const equip = (p) => Object.assign(p, {
      /** To the page of Google and back, as somebody or not. */
      async choose(who) {
        await p.click('link', 'Sign in to count');
        await p.click('link', 'Sign in with Google');
        await p.click('link', who);
      },
      async agree() {
        await p.click('checkbox', /18 or over/);
        await p.click('checkbox', /I agree/);
        await p.click('button', 'Continue');
        await p.find('heading', 'Home');
      },
      focus: () => p.evaluate('document.activeElement.textContent'),
      hash: () => p.evaluate('location.hash'),
    });
    s.open = async () => equip(await browser.open(`${s.url}/${at}`));
    const p = await s.open();
    p.newTab = async () => equip(await p.tab());
    await run(p, s);
  });

  await Promise.all([
    page('a new person signs in, says they are 18 or over, counts, signs out, and finds the same totals again', async (p, s) => {
      await p.find('heading', 'Welcome to Global Salawat');
      assert.equal(await p.evaluate('document.title'), 'Welcome · Global Salawat');
      await p.choose(ONE);
      await p.find('heading', 'Before you start');
      assert.deepEqual(s.count(), [0, 0, 0, 0, 1]);
      assert.equal((await p.find('checkbox', /18 or over/)).checked, 'false');
      await p.click('button', 'Continue');
      await p.shows('Tick the box');
      assert.deepEqual(s.count(), [0, 0, 0, 0, 1]);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await p.shows('Tick the box if you are 18 or over');
      assert.deepEqual(s.count(), [0, 0, 0, 0, 1], 'consent alone is not enough');
      await p.click('checkbox', /I agree/);
      await p.agree();
      assert.deepEqual([await p.focus(), await p.hash()], ['Home', '#home']);
      assert.deepEqual(s.count(), [1, 1, 1, 1, 0]);
      await p.shows(/Today\s+0/);
      await p.click('link', 'Count');
      await p.click('textbox', 'How many?');
      await p.type('12');
      await p.click('button', 'Submit this number');
      await p.shows(/Saved today\s+12\s/);
      await p.click('link', 'Account');
      await p.click('button', 'Sign out');
      await p.find('heading', 'Welcome to Global Salawat');
      await p.shows('You are signed out.');
      assert.equal(await p.focus(), 'Welcome to Global Salawat');
      assert.deepEqual(s.count(), [1, 1, 1, 0, 0]);
      assert.doesNotMatch(await p.text(), /12/);
      await p.choose(ONE);
      await p.shows(/Your lifetime total\s+12\s/);
      assert.deepEqual(s.count(), [1, 1, 1, 1, 0]);
      for (const url of p.asked) assert.ok([s.url, s.google].includes(new URL(url).origin), url);
      // The browser itself notes that nobody was signed in, and that the page of the made-up Google has no icon.
      assert.deepEqual(p.said.filter((line) => !/status of 40[14] /.test(line)), []);
    }),

    page('another person on the same browser has an account of their own', async (p, s) => {
      await p.choose(ONE);
      await p.agree();
      await p.click('link', 'Account');
      await p.click('button', 'Sign out');
      await p.choose(TWO);
      await p.agree();
      await p.shows(/Today\s+0/);
      assert.deepEqual(s.count(), [2, 2, 2, 1, 0]);
    }),

    page('someone who cancels at Google is told so, and can sign in again', async (p, s) => {
      await p.choose('Cancel');
      await p.shows('You didn’t finish signing in');
      assert.deepEqual(s.count(), [0, 0, 0, 0, 0]);
      await p.click('link', 'Sign in with Google');
      await p.click('link', ONE);
      await p.find('heading', 'Before you start');
    }),

    page('each way that signing in can fail has its own words', async (p) => {
      const said = new Set();
      for (const why of ['cancelled', 'late', 'unreachable', 'failed', 'other', 'unavailable']) {
        await p.evaluate(`location.hash = 'signin.${why}'`);
        said.add(await until(() => p.evaluate(`(location.hash.endsWith('${why}') && document.querySelector('[role=alert]')?.textContent) || ''`).then((words) => !said.has(words) && words), why));
      }
      assert.equal(said.size, 6);
      await p.evaluate("location.hash = 'signin.<b>'");
      await until(() => p.evaluate("!document.querySelector('[role=alert]')"), 'no words for what the server never says');
      await p.find('link', 'Sign in with Google');
    }),

    page('someone under 18 leaves nothing behind, and is only told so once that is true', async (p, s) => {
      await p.choose(ONE);
      await p.find('button', 'I am under 18');
      await p.offline(true);
      await p.click('button', 'I am under 18');
      await p.shows('can’t be reached');
      assert.equal(s.count()[4], 1);
      await p.offline(false);
      await p.meet('/v1/*', { status: 401, body: { code: 'LOCKED' } });
      await p.click('button', 'I am under 18');
      await p.shows('This site has locked.');
      await p.shows('can’t be reached');
      await p.find('heading', 'Before you start');
      await p.meet('', null);
      await p.click('button', 'I am under 18');
      await p.find('heading', 'You can’t sign up');
      assert.equal(await p.focus(), 'You can’t sign up');
      assert.deepEqual(s.count(), [0, 0, 0, 0, 0]);
    }),

    page('someone who waits too long before Continue has to sign in again', async (p, s) => {
      await p.choose(ONE);
      await p.find('heading', 'Before you start');
      s.clock.now += 16 * MINUTE;
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await p.shows('That took too long');
      assert.equal(s.count()[0], 0);
      await p.find('link', 'Sign in with Google');
    }),

    page('an 18+ screen left open in a tab does not answer for the next new person', async (p, s) => {
      await p.choose(ONE);
      await p.find('heading', 'Before you start');
      const q = await p.newTab();
      await q.choose(TWO);
      await q.find('heading', 'Before you start');
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await p.shows('Please sign in again');
      assert.equal(s.count()[0], 0);
      await q.agree();
      assert.deepEqual(s.count(), [1, 1, 1, 1, 1]);
    }),

    page('Continue never puts a new person into the account of somebody who has signed in since', async (p, s) => {
      const other = await s.open(); // somebody who has an account already
      await other.choose(TWO);
      await other.agree();
      await p.choose(ONE);
      await p.find('heading', 'Before you start');
      const q = await p.newTab();
      await q.choose(TWO);
      await q.find('heading', 'Home');
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await p.shows('Somebody else has signed in on this browser');
      await p.find('heading', 'Sign in');
      assert.doesNotMatch(await p.text(), /Today|Count/);
      assert.equal(s.count()[0], 1);
      await p.click('link', 'Sign in with Google');
      await p.click('link', ONE);
      await p.agree();
      assert.equal(s.count()[0], 2);
    }),

    page('Sign out on all devices, when this one is signed out already, does not say that the others are too', async (p, s) => {
      await p.shows('Sign-in');
      const cookie = await p.newTab();
      await cookie.click('link', 'Account');
      await cookie.click('button', 'Sign out');
      await cookie.shows('You are signed out.');
      await p.click('button', 'Sign out on all devices');
      await p.shows('Your other devices may still be signed in');
      assert.equal(s.count()[3], 0);
    }, { signedIn: true, at: '#account' }),

    page('a lost answer to Continue makes one account, and the person is in it', async (p, s) => {
      await p.choose(ONE);
      await p.meet(SIGN_UP, 'lose the answer');
      await p.agree();
      assert.deepEqual(s.count(), [1, 1, 1, 1, 0]);
    }),

    page('Continue that reaches nothing says so, and can be pressed again', async (p, s) => {
      await p.choose(ONE);
      await p.find('heading', 'Before you start');
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.offline(true);
      await p.click('button', 'Continue');
      await p.shows('can’t be reached');
      assert.equal(s.count()[0], 0);
      await p.offline(false);
      await p.click('button', 'Continue');
      await p.find('heading', 'Home');
      assert.equal(s.count()[0], 1);
    }),

    page('the time zone starts as that of the device, and the person can choose another', async (p, s) => {
      await p.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Karachi' });
      await p.choose(ONE);
      await p.find('heading', 'Before you start');
      assert.equal(await p.evaluate('document.querySelector("select").value'), 'Asia/Karachi');
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.evaluate(`{ const real = fetch; window.fetch = async () => { window.fetch = real; return Response.json({ code: 'VALIDATION_FAILED' }, { status: 400 }); }; }`);
      await p.click('button', 'Continue');
      await p.shows('Choose another time zone. If that doesn’t help, choose another name.');
      const chosen = await p.evaluate(`(() => { const s = document.querySelector('select'); s.value = 'Africa/Lagos'; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
      assert.equal(chosen, 'Africa/Lagos');
      await p.click('button', 'Continue');
      await p.find('heading', 'Home');
      assert.equal(s.zone(), 'Africa/Lagos');
    }),

    page('if the device has no time zone, the person must choose one', async (p, s) => {
      await p.choose(ONE);
      await p.find('heading', 'Before you start');
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "const real = Intl.DateTimeFormat.prototype.resolvedOptions; Intl.DateTimeFormat.prototype.resolvedOptions = function () { return { ...real.call(this), timeZone: 'Etc/Unknown' }; };" });
      await p.reload();
      await until(() => p.evaluate("document.querySelector('select')?.value === ''"), 'no zone chosen');
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await p.shows('Choose your time zone');
      assert.equal(s.count()[0], 0);
    }),

    page('signing out while the server can’t be reached says that the person is still signed in', async (p, s) => {
      await p.shows('Sign-in');
      await p.offline(true);
      await p.click('button', 'Sign out');
      await p.shows('You are still signed in');
      assert.equal(s.count()[3], 1);
      await p.offline(false);
      await p.click('button', 'Sign out');
      await p.shows('You are signed out.');
      assert.equal(s.count()[3], 0);
    }, { signedIn: true, at: '#account' }),

    page('a lost answer to Sign out still signs out', async (p, s) => {
      await p.shows('Sign-in');
      await p.meet(SIGN_OUT, 'lose the answer');
      await p.click('button', 'Sign out');
      await p.shows('You are signed out.');
      assert.equal(s.count()[3], 0);
    }, { signedIn: true, at: '#account' }),

    page('Sign out ends this browser only, and Sign out on all devices ends every one', async (p, s) => {
      const [q, r] = [await s.open(), await s.open()];
      for (const one of [p, q, r]) { await one.choose(ONE); if ((await one.find('heading', /^(Home|Before you start)$/)).name !== 'Home') await one.agree(); }
      assert.equal(s.count()[3], 3);
      await p.click('link', 'Account');
      await p.click('button', 'Sign out');
      await p.shows('You are signed out.');
      assert.equal(s.count()[3], 2);
      await q.click('link', 'Account');
      await q.click('button', 'Sign out on all devices');
      await q.shows('You are signed out.');
      assert.equal(s.count()[3], 0);
      await r.reload();
      await r.find('heading', 'Welcome to Global Salawat');
    }),

    page('if somebody else has signed in since, Sign out in an old tab signs nobody out', async (p, s) => {
      await p.choose(ONE);
      await p.agree();
      await p.click('link', 'Account');
      const q = await p.newTab();
      await q.click('link', 'Account');
      await q.click('button', 'Sign out');
      await q.choose(TWO);
      await q.agree();
      await p.click('link', 'Count');
      await p.click('button', 'Tap to count one');
      await p.shows(/Not submitted\s+1\s/);
      await p.click('link', 'Account');
      await p.click('button', 'Sign out');
      await p.click('button', 'Keep for this account');
      await p.shows('Somebody else has signed in');
      assert.equal(s.count()[3], 1);
      await p.click('link', 'Count'); // now it is about the other person, from the start
      await p.shows(/Not submitted\s+0\s/);
      await q.reload();
      await q.find('heading', 'Home');
    }),
  ]);
});
