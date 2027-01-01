// Whether everybody can use the screens for signing in and out, and whole journeys of two people (#112, PR 5). Synthetic data only.
// WCAG 2.2 AA is a yardstick here, not an approved target (D12).
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { PEOPLE } from '../../src/local/made-up-google.mjs';
import { DatabaseSync } from 'node:sqlite';
import { audit, focus } from './lib/audit.mjs';
import { buildApp, chrome, only, serve, until } from './lib/page.mjs';

const TAP = 'Tap to count one';
const SUBMISSIONS = '/v1/submissions';
const ROLES = ['button', 'link', 'textbox', 'checkbox', 'combobox', 'image', 'dialog', 'heading', 'navigation'];
const binary = findBrowser();

test('Signing in, for everybody', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 3 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  const equip = (p) => Object.assign(p, {
    focus: () => p.evaluate(`(${focus})()`),
    /** Presses Tab until the focus is on the control with this name. Each stop on the way must be seen. */
    async tabTo(name) {
      for (let i = 0; i < 40; i += 1) {
        await p.key('Tab');
        const at = await p.focus();
        if (at.tag === 'BODY') continue; // its name is all the words of the page
        assert.deepEqual([at.name, at.ring, at.hidden], [at.name, true, false]);
        if (name instanceof RegExp ? name.test(at.name) : at.name === name) return;
      }
      assert.fail(`Tab never reaches "${name}"`);
    },
    async press(name, key = 'Enter') { await p.tabTo(name); await p.key(key); },
    /** The screen is there, with the focus on its heading: only then does Tab go on from it. */
    arrived: (title) => until(async () => { const at = await p.focus(); return at.tag === 'H1' && at.name === title; }, `the focus on "${title}"`),
    async back() { await p.lookAway(); await p.lookBack(); },
    async go(link) { await p.click('link', link); await p.find('heading', link); },
    /** All the way in, as a person of the made-up Google. */
    async signIn({ name }) {
      await p.click('link', 'Sign in to count');
      await p.click('link', 'Sign in with Google');
      await p.click('link', name);
      if ((await p.find('heading', /^(Home|Before you start)$/)).name === 'Home') return;
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await p.find('heading', 'Home');
    },
    async signOut(answer) {
      await p.go('Account');
      await p.click('button', 'Sign out');
      if (answer) await p.click('button', answer);
      await p.shows('You are signed out.');
    },
    async tap(times) {
      await p.go('Count');
      await p.click('button', TAP, { times });
      await p.shows(new RegExp(`Not submitted\\s+${times}\\s`));
    },
  });
  const page = (name, run, options = {}) => only(t, name, async (t) => {
    const journal = new DatabaseSync(':memory:');
    const s = await serve(dist, { signedIn: false, journal });
    s.stopJournal = () => journal.exec('ALTER TABLE deletion_entries RENAME TO away'); // a deletion then starts, and can't be finished
    s.mendJournal = () => journal.exec('ALTER TABLE away RENAME TO deletion_entries');
    t.after(s.close);
    s.all = (sql) => s.sqlite.prepare(sql).all().map((r) => Object.values(r));
    /** [sub of the person, units] of everything saved, in order. */
    s.saved = () => s.all('SELECT i.sub, l.units FROM ledger l JOIN sign_in_identities i ON i.account_id = l.account_id ORDER BY l.rowid');
    const p = equip(await browser.open(s.url, options));
    p.newTab = async () => equip(await p.tab());
    await p.find('heading', 'Welcome to Global Salawat');
    await run(p, s);
  });
  const [ONE, TWO] = PEOPLE;

  /** Goes through every screen, message and question of signing in and out, and calls look(where) at each. */
  async function everything(p, s, look) {
    await look('Welcome');
    await p.click('link', 'Sign in to count');
    await p.find('heading', 'Sign in');
    await look('Sign in');
    for (const why of ['cancelled', 'late', 'unreachable', 'failed', 'other', 'unavailable', 'deleting']) {
      await p.evaluate(`document.querySelector('[role=alert]')?.setAttribute('data-old', ''); location.hash = 'signin.${why}'`);
      await until(() => p.evaluate("Boolean(document.querySelector('[role=alert]:not([data-old])'))"), why);
      await look(`Sign in, ${why}`);
    }
    await p.click('link', 'Sign in with Google');
    await p.click('link', ONE.name);
    await p.find('heading', 'Before you start');
    await look('Before you start');
    await p.click('button', 'Continue');
    await p.shows('Tick the box');
    await look('Before you start, without the tick');
    await p.click('button', 'I am under 18');
    await p.find('heading', 'You can’t sign up');
    await look('You can’t sign up');
    await p.click('link', 'Back to the start');
    await p.signIn(ONE);
    await p.go('Account');
    await look('Account');
    await p.offline(true);
    await p.click('button', 'Sign out');
    await p.shows('You are still signed in');
    await look('Account, still signed in');
    await p.offline(false);
    await p.tap(3);
    await p.go('Account');
    await p.click('button', 'Sign out');
    await p.find('button', 'Submit now');
    await look('the question before signing out');
    await p.offline(true);
    await p.click('button', 'Submit now');
    await p.shows('You are offline');
    await look('the question, offline');
    await p.meet(SUBMISSIONS, { status: 503, body: {} });
    await p.offline(false);
    await p.click('button', 'Discard');
    await p.find('button', 'Discard and sign out');
    await look('the question before discarding');
    await p.click('button', 'Cancel');
    await p.signOut('Keep for this account');
    await look('Welcome, signed out');
    await p.meet('', null);
    await p.signIn(TWO);
    await p.shows('Counts of another account');
    await look('Home, with counts of another account');
    await p.meet('/v1/*', { status: 401, body: { code: 'LOCKED' } });
    await p.lookAway();
    await p.lookBack();
    await p.shows('This site has locked.');
    await look('Home, while the site has locked');
    await p.meet('', null);
    await p.lookAway();
    await p.lookBack();
    await p.click('button', 'Discard them');
    await p.find('button', 'Keep them');
    await look('the question about another account');
    await p.click('button', 'Keep them');
    s.sqlite.exec('DELETE FROM sessions');
    await p.back();
    await p.shows('You are signed out here.');
    await look('Home, signed out in the middle');
    await p.click('link', 'Sign in again');
    await p.click('link', TWO.name);
    await p.tap(2);
    await p.go('Account');
    await p.go('Delete account');
    await p.click('button', 'Delete my account');
    await p.shows('Tick the box');
    await look('Delete account, without the tick');
    await p.offline(true);
    await p.shows('You need to be online');
    await look('Delete account, offline');
    await p.offline(false);
    await p.click('checkbox', /can’t be undone/);
    s.stopJournal();
    await p.click('button', 'Delete my account');
    await p.find('heading', 'Deletion in progress');
    await look('Deletion in progress');
    s.mendJournal();
    await p.click('button', 'Check again');
    await p.find('heading', 'Account deleted');
    await look('Account deleted');
  }

  await Promise.all([
    ...[
      ['in light', {}],
      ['in dark', { dark: true }],
      ['320 pixels wide', { width: 320, height: 640 }],
      ['at 200% text size, with wide letters', { before: 'addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; document.documentElement.style.letterSpacing = "0.05em"; });' }],
      ['on a wide screen', { width: 1200, height: 800 }],
    ].map(([name, options]) => page(`every screen ${name}: contrast, sizes, names, and nothing cut off`, async (p, s) => {
      const wrong = [];
      let looked = 0;
      await everything(p, s, async (where) => {
        looked += 1;
        for (const what of await p.evaluate(`(${audit})()`)) wrong.push(`${where}: ${what}`);
        const tree = await p.tree();
        for (const n of tree) if (ROLES.includes(n.role) && !n.name) wrong.push(`${where}: a ${n.role} without a name`);
        if (tree.filter((n) => n.role === 'heading' && n.level === 1).length !== (tree.some((n) => n.role === 'dialog') ? 0 : 1)) wrong.push(`${where}: not one main heading`);
        if (await p.evaluate("document.title === 'Global Salawat'")) wrong.push(`${where}: a title without the name of the screen`);
      });
      assert.deepEqual([wrong, looked], [[], 26]);
    }, options)),

    page('with the keyboard alone: sign in, say 18 or over, choose a zone, count, sign out with a question, and sign in again', async (p, s) => {
      await p.press('Sign in to count');
      await p.arrived('Sign in');
      await p.press('Sign in with Google');
      await p.find('link', ONE.name);
      await p.key('Tab');
      await p.key('Enter');
      await p.find('heading', 'Before you start');
      await p.press('Continue');
      await p.shows('Tick the box');
      await p.evaluate('document.activeElement.blur()');
      await p.press(/18 or over/, ' ');
      await until(async () => (await p.find('checkbox', /18 or over/)).checked === 'true', 'the box to be ticked');
      await p.press(/I agree/, ' ');
      await until(async () => (await p.find('checkbox', /I agree/)).checked === 'true', 'the second box to be ticked');
      await p.tabTo('Time zone');
      for (const key of 'Asia/Kar') await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key }); // typing finds it in the list
      await until(() => p.evaluate("document.querySelector('select').value === 'Asia/Karachi'"), 'the zone that was typed');
      await p.key('Tab');
      await p.key('Enter');
      await p.arrived('Home');
      assert.deepEqual(s.all('SELECT zone FROM accounts'), [['Asia/Karachi']]);
      await p.press('Count');
      await p.arrived('Count');
      await p.press(TAP, ' ');
      await p.shows('Submit 1');
      await p.press('Account');
      await p.arrived('Account');
      await p.press('Sign out');
      await p.find('button', 'Submit now');
      await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
      await until(() => p.evaluate("!document.querySelector('dialog')"), 'the question to be gone');
      assert.equal((await p.focus()).name, 'Sign out');
      await p.key('Enter');
      await p.find('button', 'Submit now');
      await p.press('Submit now');
      await p.arrived('Welcome to Global Salawat');
      assert.deepEqual(s.saved(), [[ONE.sub, 1]]);
      await p.press('Sign in to count');
      await p.arrived('Sign in');
      await p.press('Sign in with Google');
      await p.find('link', ONE.name);
      await p.key('Tab');
      await p.key('Enter');
      await p.shows(/Your lifetime total\s+1\s/);
    }, { height: 600 }),

    page('with the keyboard alone, a person counts, deletes the account, and signs in again as a new person at 0; the total of everybody stays', async (p, s) => {
      await p.signIn(ONE);
      await p.tap(4);
      await p.click('button', 'Submit 4');
      await p.shows(/Saved today\s+4\s/);
      const totals = () => s.all('SELECT gross_added_units, corrected_units FROM global_counter').concat(s.all('SELECT attributed_month, accepted_units, accepted_rows FROM month_totals'));
      const before = totals();
      await p.press('Account');
      await p.arrived('Account');
      await p.press('Delete account');
      await p.arrived('Delete account');
      await p.press(/can’t be undone/, ' ');
      await p.press('Delete my account');
      await p.arrived('Account deleted');
      assert.deepEqual([s.all('SELECT * FROM accounts'), s.all('SELECT * FROM ledger'), totals()], [[], [], before]);
      await p.press('Back to the start');
      await p.arrived('Welcome to Global Salawat');
      await p.press('Sign in to count');
      await p.arrived('Sign in');
      await p.press('Sign in with Google');
      await p.find('link', ONE.name);
      await p.key('Tab');
      await p.key('Enter');
      await p.find('heading', 'Before you start');
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await p.shows('You haven’t counted yet');
      await p.tap(1);
      await p.click('button', 'Submit 1');
      await p.shows(/Saved today\s+1\s/);
      assert.equal(s.all('SELECT gross_added_units FROM global_counter')[0][0], 5);
    }),

    page('what is wrong is told to assistive technology, and belongs to its field', async (p) => {
      const told = (role, words) => until(() => p.evaluate(`[...document.querySelectorAll('[role=${role}]')].some((e) => e.textContent.includes(${JSON.stringify(words)}))`), `${role}: ${words}`);
      await p.click('link', 'Sign in to count');
      await p.click('link', 'Sign in with Google');
      await p.click('link', 'Cancel');
      await told('alert', 'You didn’t finish');
      await p.click('link', 'Sign in with Google');
      await p.click('link', ONE.name);
      await p.click('button', 'Continue');
      await told('alert', 'Tick the box');
      assert.equal((await p.find('checkbox', /18 or over/)).invalid, 'true');
      assert.match(await p.evaluate("document.getElementById(document.querySelector('[aria-invalid=true]').getAttribute('aria-describedby'))?.textContent ?? ''"), /^Tick the box/);
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.offline(true);
      await p.click('button', 'Continue');
      await told('alert', 'can’t be reached');
      await p.offline(false);
      await p.click('button', 'Continue');
      await p.find('heading', 'Home');
      await p.signOut();
      await told('status', 'You are signed out.');
    }),

    page('two people in two tabs, with a count under way in the first: each count is in the right account, once', async (p, s) => {
      await p.signIn(ONE);
      await p.tap(5);
      const q = await p.newTab();
      await q.find('heading', 'Home');
      await q.signOut('Keep for this account');
      await q.signIn(TWO);
      await p.click('button', 'Submit 5');
      await p.shows('You are signed out here.');
      assert.deepEqual(s.saved(), []);
      await q.tap(7);
      await q.click('button', 'Submit 7');
      await q.shows(/Saved today\s+7\s/);
      await p.back();
      await p.shows('You are signed out here.');
      assert.doesNotMatch(await p.text(), /\b7\b/);
      await q.signOut();
      await q.signIn(ONE);
      await q.shows(/Your lifetime total\s+5\s/);
      await p.back();
      await until(async () => !(await p.text()).includes('signed out here'), 'the first tab to go on');
      await p.shows(/Saved today\s+5\s/);
      assert.deepEqual(s.saved(), [[TWO.sub, 7], [ONE.sub, 5]]);
    }),

    page('after a whole journey the database holds only what the plan names, and no address held an account', async (p, s) => {
      await p.signIn(ONE);
      await p.tap(2);
      const account = await p.evaluate("fetch('/v1/session').then((r) => r.json()).then((x) => x.account)");
      await p.signOut('Submit now');
      const tables = s.all("SELECT name FROM sqlite_master WHERE type = 'table'").flat();
      const all = JSON.stringify(tables.map((name) => s.sqlite.prepare(`SELECT * FROM "${name}"`).all()));
      assert.ok(all.includes(ONE.sub) && all.includes(account)); // so the next line looks at the right thing
      for (const word of [ONE.email, ONE.name, 'made-up-access-token', 'id_token']) assert.ok(!all.includes(word), word);
      assert.deepEqual(s.all('SELECT count(*) FROM sessions').concat(s.all('SELECT count(*) FROM started_sign_ups')), [[0], [0]]);
      for (const url of p.asked) assert.ok(!url.includes(account) && !url.includes(ONE.sub), url);
    }),
  ]);
});
