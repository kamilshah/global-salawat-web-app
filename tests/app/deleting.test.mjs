// Deleting an account, on this device and on others, in a real browser with the made-up Google (#120, PR 3). Synthetic data only.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { dump } from '../db/lib/database.mjs';
import { findBrowser } from '../client/lib/chromium.mjs';
import { acting, another } from './lib/groups.mjs';
import { audit } from './lib/audit.mjs';
import { NOW, PERSON, buildApp, chrome, deviceClock, only, serve, until } from './lib/page.mjs';

const TAP = 'Tap to count one';
const DELETE = 'Delete my account';
const GONE = 'Account deleted';
const GOING = 'Deletion in progress';
const binary = findBrowser();
/** Everything the device holds, of anybody: [[account, what], ...]. */
const HELD = `Promise.all(['global-salawat', 'global-salawat-corrections'].map((name) => new Promise((resolve) => { const o = indexedDB.open(name, 1); o.onupgradeneeded = () => o.result.createObjectStore('counts', { keyPath: 'account' }); o.onsuccess = () => { const all = o.result.transaction('counts').objectStore('counts').getAll(); all.onsuccess = () => { o.result.close(); resolve(all.result); }; }; }))).then((r) => r.flat().map((x) => [x.account, x.items.map((i) => i.units)]))`;
const LAST = "localStorage.getItem('global-salawat-account')";

test('Deleting', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** The made-up person is signed in, has 5 saved, and has tapped 3 that are not submitted. */
  const page = (name, run, { before = '' } = {}) => only(t, name, async (t) => {
    const journal = new DatabaseSync(':memory:');
    const s = await serve(dist, { journal });
    t.after(s.close);
    s.units = () => dump(s.sqlite).ledger.map((r) => r.units);
    s.total = () => s.sqlite.prepare('SELECT gross_added_units - corrected_units AS n FROM global_counter').get().n;
    s.accounts = () => s.sqlite.prepare('SELECT ref, state FROM accounts').all().map((r) => [r.ref, r.state]);
    /** Whether the journal can be written: without it a deletion starts, and can't be finished. */
    s.journal = (there) => journal.exec(there ? 'ALTER TABLE away RENAME TO deletion_entries' : 'ALTER TABLE deletion_entries RENAME TO away');
    /** As another device of the person would, all the way. */
    s.elsewhere = async () => (await fetch(`${s.url}/v1/me/delete`, { method: 'POST', headers: s.headers, body: '{}' })).status;
    const p = await browser.open(`${s.url}/#count`, { before: deviceClock(NOW) + before });
    Object.assign(p, {
      held: () => p.evaluate(HELD),
      heading: (name) => p.find('heading', name),
      go: async (link) => { await p.click('link', link); await p.heading(link); },
      back: async () => { await p.lookAway(); await p.lookBack(); },
      async ask({ tick = true } = {}) {
        await p.go('Account');
        await p.go('Delete account');
        if (tick) await p.click('checkbox', /can’t be undone/);
        await p.click('button', DELETE);
      },
    });
    await p.click('textbox', 'How many?');
    await p.type('5');
    await p.click('button', 'Submit this number');
    await p.shows(/Saved today\s+5\s/);
    await p.click('button', TAP, { times: 3 });
    await p.shows(/Not submitted\s+3\s/);
    await run(p, s);
  });

  await Promise.all([
    page('the screen says what goes and what stays, and deletes nothing without the tick', async (p, s) => {
      await p.ask({ tick: false });
      await p.shows('Tick the box');
      const text = await p.text();
      for (const words of ['can’t be undone', 'stays in the total of everybody', '3 not submitted.']) assert.ok(text.includes(words), words);
      const box = (await p.tree()).find((n) => n.role === 'checkbox');
      assert.deepEqual([box.checked, box.invalid], ['false', 'true']);
      assert.deepEqual([s.accounts(), s.units(), await p.held()], [[[PERSON.account, 'ACTIVE']], [5], [[PERSON.account, [3]]]]);
    }),

    page('a person deletes their account: it is said, this device is empty, and the total of everybody stays', async (p, s) => {
      await p.ask();
      await p.heading(GONE);
      assert.equal(await p.evaluate("document.activeElement.textContent"), GONE);
      assert.match(await p.evaluate('document.title'), /^Account deleted/);
      assert.deepEqual([s.accounts(), s.units(), s.total(), await p.held(), await p.evaluate(LAST)], [[], [], 5, [], null]);
      await p.click('button', 'Back to the start');
      await p.heading('Welcome to Global Salawat');
      await p.reload();
      await p.heading('Welcome to Global Salawat');
    }),

    page('the only owner of a group is told which, and can delete their account once somebody else is an owner', async (p, s) => {
      const [me, other] = [acting(s, s.headers), another(s, 9)];
      const [group] = [await me.create('W'.repeat(40)), await other.join(await other.link(await other.create('Harbour Walk')))];
      await other.join(await me.link(group));
      await p.go('Account');
      await p.go('Delete account');
      await p.shows(/You are the only owner of a group:\s+W{40}/);
      assert.ok(!(await p.text()).includes('Harbour'));
      assert.deepEqual(await p.evaluate(`(${audit})()`), []);
      await p.click('checkbox', /can’t be undone/);
      assert.equal((await p.find('button', DELETE)).disabled, true);
      s.sqlite.exec(`UPDATE group_members SET role = 'OWNER' WHERE group_id = '${group}'`);
      await p.back();
      await until(async () => !(await p.text()).includes('the only owner'), 'the groups to be read again');
      await p.click('button', DELETE);
      await p.heading(GONE);
    }),

    page('the only owner can delete a group there, after being asked, and then the account', async (p, s) => {
      const [me, other] = [acting(s, s.headers), another(s, 9)];
      await other.join(await me.link(await me.create('Harbour Walk')));
      const groups = () => s.sqlite.prepare('SELECT name FROM groups').all().map((g) => g.name);
      await p.go('Account');
      await p.go('Delete account');
      await p.click('button', 'Delete the group Harbour Walk');
      await p.find('heading', 'Delete Harbour Walk?');
      assert.deepEqual(await p.evaluate(`(${audit})()`), []);
      await p.click('button', 'Keep it');
      assert.deepEqual(groups(), ['Harbour Walk']);
      await p.click('button', 'Delete the group Harbour Walk');
      await p.click('button', 'Delete group');
      await until(async () => !(await p.text()).includes('the only owner'), 'the group to go');
      assert.deepEqual([groups(), s.accounts().length], [[], 2]);
      await p.click('checkbox', /can’t be undone/);
      await p.click('button', DELETE);
      await p.heading(GONE);
    }),

    page('who becomes the only owner just before is told why the account is still there', async (p, s) => {
      await p.go('Account');
      await p.go('Delete account');
      await p.find('button', DELETE);
      await acting(s, s.headers).create('Harbour Walk');
      await p.click('checkbox', /can’t be undone/);
      await p.click('button', DELETE);
      await p.shows('Your account has not been deleted, as a group would be left without an owner.');
      await p.shows(/You are the only owner of a group:\s+Harbour Walk/);
      assert.deepEqual(s.accounts(), [[PERSON.account, 'ACTIVE']]);
    }),

    page('offline it can’t be asked for', async (p, s) => {
      await p.offline(true);
      await p.go('Account');
      await p.go('Delete account');
      await p.shows('You need to be online');
      assert.equal((await p.find('button', DELETE)).disabled, true); // before it is pressed: an attempt under way turns it off too
      await p.click('checkbox', /can’t be undone/);
      await p.click('button', DELETE);
      await p.offline(false);
      await until(async () => !(await p.find('button', DELETE)).disabled, 'the button to work');
      assert.deepEqual([s.accounts().length, (await p.held()).length], [1, 1]);
    }),

    page('an answer that is lost: what the server says of the account next is what counts', async (p, s) => {
      await p.meet('/v1/me/delete', 'lose the answer');
      await p.ask();
      await p.heading(GONE);
      assert.deepEqual([s.accounts(), await p.held()], [[], []]);
    }),

    page('an answer that does not come from the server removes nothing from the device', async (p, s) => {
      await p.go('Account');
      await p.go('Delete account');
      await p.click('checkbox', /can’t be undone/);
      await p.block('*/v1/me/delete'); // it never arrives
      for (const [status, body, words] of [[200, {}, 'can’t say'], [410, {}, 'can’t say'], [410, { code: 'OTHER' }, 'can’t say'], [500, { code: 'ACCOUNT_DELETED' }, 'can’t say'], [409, { code: 'ACCOUNT_DELETED' }, 'can’t say'], [404, {}, 'can’t say'], [401, {}, 'can’t say'], [404, { code: 'UNAUTHENTICATED' }, 'can’t say']]) {
        await p.meet('/v1/session', { status, body });
        await p.click('button', DELETE);
        await p.shows(words);
        await until(async () => !(await p.find('button', DELETE)).disabled, 'the end of the attempt');
      }
      await p.meet('', null);
      await p.click('button', DELETE);
      await p.shows('has not been deleted');
      assert.deepEqual([s.accounts(), await p.held()], [[[PERSON.account, 'ACTIVE']], [[PERSON.account, [3]]]]);
    }),

    page('an old tab that learns of its deletion does not forget who is signed in now', async (p, s) => {
      await s.elsewhere();
      await p.evaluate("localStorage.setItem('global-salawat-account', 'somebody-else')"); // as another tab does when they sign in
      await p.back();
      await p.heading(GONE);
      assert.deepEqual([await p.evaluate(LAST), await p.held()], ['somebody-else', []]);
    }),

    page('while it can’t be finished, the person is told so and the device keeps its counts; then they go', async (p, s) => {
      s.journal(false);
      await p.ask();
      await p.heading(GOING);
      assert.deepEqual([s.accounts(), s.units(), await p.held()], [[[PERSON.account, 'DELETING']], [5], [[PERSON.account, [3]]]]);
      await p.click('button', 'Check again');
      await p.heading(GOING);
      await p.reload();
      await p.heading(GOING);
      assert.deepEqual(await p.held(), [[PERSON.account, [3]]]);
      s.journal(true);
      await p.click('button', 'Check again');
      await p.heading(GONE);
      assert.deepEqual([s.accounts(), s.total(), await p.held()], [[], 5, []]);
    }),

    page('another device is told as soon as it is looked at, and removes what it has', async (p, s) => {
      assert.equal(await s.elsewhere(), 200);
      await p.back();
      await p.heading(GONE);
      assert.deepEqual(await p.held(), []);
    }),

    page('another device that was closed is told when the app is next opened', async (p, s) => {
      await p.evaluate("location.href = 'about:blank'");
      await s.elsewhere();
      await p.send('Page.navigate', { url: s.url });
      await p.heading(GONE);
      assert.deepEqual([await p.held(), await p.evaluate(LAST)], [[], null]);
    }),

    page('a count sent from another device after it is kept, never sent for anybody, and goes', async (p, s) => {
      s.journal(false);
      assert.equal(await s.elsewhere(), 409);
      await p.click('button', 'Submit 3');
      await p.heading(GOING);
      assert.deepEqual([s.units(), await p.held()], [[5], [[PERSON.account, [3]]]]);
    }),

    page('counts kept at signing out stay, as those of another account, also after it is deleted', async (p, s) => {
      await p.go('Account');
      await p.click('button', 'Sign out');
      await p.click('button', 'Keep for this account');
      await p.shows('You are signed out.');
      assert.equal(await p.evaluate(LAST), null);
      s.startSession();
      await s.elsewhere();
      await p.reload();
      await p.heading('Welcome to Global Salawat');
      await p.click('link', 'Sign in to count');
      await p.click('link', 'Sign in with Google');
      await p.click('link', 'Made-up person 2');
      await p.click('checkbox', /18 or over/);
      await p.click('checkbox', /I agree/);
      await p.click('button', 'Continue');
      await p.shows('Counts of another account');
      assert.deepEqual(await p.held(), [[PERSON.account, [3]]]);
    }),

    page('if the device can’t remove them, it says so, and tries again when next opened', async (p) => {
      await p.evaluate("globalThis.broken = true");
      await p.ask();
      await p.heading(GONE);
      await p.shows('couldn’t remove');
      assert.deepEqual(await p.held(), [[PERSON.account, [3]]]);
      await p.reload();
      await p.heading(GONE);
      await until(async () => !(await p.text()).includes('couldn’t remove'), 'the counts to be gone');
      assert.deepEqual(await p.held(), []);
    }, { before: `{ const real = IDBObjectStore.prototype.delete; IDBObjectStore.prototype.delete = function (...a) { if (globalThis.broken) throw new DOMException('no', 'UnknownError'); return real.apply(this, a); }; }` }),

    page('somebody else who has signed in in another tab is not deleted, and stays signed in', async (p, s) => {
      const day = '2027-01-31';
      s.sqlite.prepare("INSERT INTO accounts (id, zone, created_at, ref) VALUES ('made-up-account-2', 'UTC', 0, 'made-up-other')").run();
      await p.go('Account');
      await p.go('Delete account');
      await p.click('checkbox', /can’t be undone/);
      s.sqlite.prepare("UPDATE sessions SET account_id = 'made-up-account-2', renewed_day = ?").run(day);
      await p.click('button', DELETE);
      await p.shows('Somebody else has signed in');
      await p.shows('was not deleted');
      assert.deepEqual([s.accounts(), await p.held()], [[[PERSON.account, 'ACTIVE'], ['made-up-other', 'ACTIVE']], [[PERSON.account, [3]]]]);
    }),
  ]);
});
