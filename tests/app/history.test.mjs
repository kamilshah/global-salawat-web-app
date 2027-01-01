// History, a day and Correct, in a real browser against the real handlers (#106, PR 3). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { dump } from '../db/lib/database.mjs';
import { findBrowser } from '../client/lib/chromium.mjs';
import { NOW, buildApp, chrome, deviceClock, only, serve, until } from './lib/page.mjs';

const DAY = 86_400_000;
const CORRECTIONS = '/v1/corrections';
const FIELD = 'How many to take off?';
/** For options.before: an answer to a path that has a number in late[path] is given that many milliseconds later. */
const LATE = `{ const real = fetch; globalThis.late = {}; globalThis.fetch = async (url, more) => { const answer = await real(url, more); const name = Object.keys(late).find((n) => String(url).includes(n) && late[n].length); if (name) await new Promise((go) => setTimeout(go, late[name].shift())); return answer; }; }`;
const binary = findBrowser();

test('History', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });
  /** Opens the app on the day of an entry of 10, saved at 10:00 on 31 January, or on another screen. */
  const page = (name, run, { at = '#day/2027-01-31', first = 10, clock = NOW, before = '' } = {}) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    s.ledger = () => dump(s.sqlite).ledger.map((r) => r.units);
    const post = async (path, body) => (await fetch(s.url + path, { method: 'POST', headers: s.headers, body: JSON.stringify({ op_id: crypto.randomUUID(), ...body }) })).json();
    /** What another device of the same person does. */
    s.add = (units, before = 0) => {
      const [now, time] = [s.clock.now, new Date(s.clock.now - before).toISOString()];
      s.clock.now -= before;
      return post('/v1/submissions', { units, source: 'TAP', claimed_occurred_at: time, sent_at: time }).finally(() => { s.clock.now = now; });
    };
    s.claim = (units, time) => post('/v1/submissions', { units, source: 'MANUAL', claimed_occurred_at: new Date(time).toISOString(), sent_at: new Date(s.clock.now).toISOString() });
    s.correct = (id, units) => post(CORRECTIONS, { submission_id: id, units });
    if (first) s.first = (await s.add(first)).submission_id;
    const p = await browser.open(`${s.url}/${at}`, { before: deviceClock(clock) + before });
    await p.shows('Test version'); // before that the page is not there yet, and what is set for it would be lost
    /** Opens Correct, enters a number and says yes. */
    p.fill = async (number, entry = /^Correct the entry of/) => {
      await p.click('button', entry);
      await p.find('textbox', FIELD);
      await p.type(String(number));
      await p.click('button', 'Continue');
    };
    p.correct = async (number, press = {}) => { await p.fill(number); await p.click('button', `Take ${number} off`, press); };
    p.sent = () => p.asked.filter((url) => url.endsWith(CORRECTIONS)).length;
    /** The entry is locked, and the attempt that was under way has ended, so that what is set next is met by the next one. */
    p.locked = async (number) => {
      await p.shows(`${number} being taken off`);
      await until(async () => (await p.tree()).some((n) => n.role === 'button' && n.name === 'Check again' && !n.disabled), 'the attempt to end');
      assert.equal((await p.tree()).filter((n) => n.role === 'button' && n.name.startsWith('Correct the')).length, 0);
    };
    p.focused = () => p.evaluate('document.activeElement.textContent');
    await run(p, s);
  });

  await Promise.all([
    page('the lifetime total and this month by day, then a day with its entries, agree with the ledger', async (p, s) => {
      await s.add(5, 40 * DAY);
      await s.add(4, 2 * DAY);
      const { submission_id: id } = await s.add(6, 2 * DAY + 3_600_000);
      await s.correct(id, 6);
      await s.add(1200 - 210); await s.add(200);
      await p.reload();
      await p.shows(/Your lifetime total\s+1,209/);
      await p.shows(/January 2027[\s\S]*31 January 2027 \(today\)\s+1,200\s+29 January 2027\s+4$/);
      assert.doesNotMatch(await p.text(), /December/);
      await p.click('link', /^29 January 2027/);
      await p.shows(/4\s+saved at 10:00[\s\S]*0\s+saved at 09:00\s+Nothing left to correct/);
      assert.equal(await p.evaluate('document.title'), '29 January 2027 · Global Salawat');
      assert.equal(await p.focused(), '29 January 2027');
      assert.equal((await p.find('link', 'History')).name, 'History');
      await p.evaluate('history.back()');
      await p.shows('Your lifetime total');
      assert.deepEqual(p.said, []);
    }, { at: '#history' }),

    page('an entry saved on a later day than its own says when it was saved', async (p, s) => {
      await p.shows('No saved counts on this day.');
      await s.claim(8, NOW - 20 * 3_600_000);
      await p.lookAway();
      await p.lookBack();
      await p.shows(/8\s+saved at 10:00 on 31 January 2027/);
      await p.find('button', 'Correct the entry of 8 saved at 10:00 on 31 January 2027');
    }, { at: '#day/2027-01-30' }),

    page('a month with nothing in it says so, and a count of last month is not in it', async (p, s) => {
      await p.shows('No saved counts this month yet.');
      await s.add(5, 40 * DAY);
      await p.reload();
      await p.shows(/Your lifetime total\s+5/);
      await p.shows('No saved counts this month yet.');
    }, { at: '#history', first: 0 }),

    page('a day that this month does not hold, and an address that is no day', async (p, s) => {
      await p.shows('Only the days of this month can be shown.');
      assert.equal(p.asked.filter((url) => url.includes('/entries')).length, 0);
      await p.evaluate("location.hash = 'day/2027-01-30'");
      await p.shows('No saved counts on this day.');
      await p.evaluate("location.hash = 'day/2027-02-31'");
      await p.find('heading', 'Home');
      assert.deepEqual(s.ledger(), [10]);
    }, { at: '#day/2026-12-31' }),

    page('entries that can’t be read are never shown as none', async (p) => {
      await p.shows('saved at 10:00');
      for (const answer of [{ status: 500, body: {} }, { status: 200, body: {} }, { status: 200, body: { entries: [{ units: 10 }] } }, { status: 200, body: { entries: [{ submission_id: 'x', units: -1, accepted_at: '2027-01-31T10:00:00.000Z', late_attribution: false }] } }]) {
        await p.meet('/entries?*', answer);
        await p.lookAway();
        await p.lookBack();
        await p.shows('This day can’t be loaded.');
        assert.doesNotMatch(await p.text(), /No saved counts|saved at/);
        await p.meet('/entries?*', null);
        await p.click('button', 'Try again');
        await p.shows('saved at 10:00');
      }
      await p.meet('/totals', { status: 500, body: {} });
      await p.click('link', 'History');
      await p.lookAway();
      await p.lookBack();
      await p.shows('Your history can’t be loaded.');
      assert.doesNotMatch(await p.text(), /lifetime|No saved counts/);
    }),

    page('the days and times are those of the account, also when the device clock is a year out', async (p) => {
      await p.shows('saved at 10:00');
      await p.click('link', 'History');
      await p.shows(/January 2027[\s\S]*31 January 2027 \(today\)\s+10/);
    }, { clock: NOW + 365 * DAY }),

    page('a correction is asked twice, taken off once, and the entry, the day and the totals follow', async (p, s) => {
      await p.fill(3);
      await p.shows('7 will be left');
      assert.equal(p.sent(), 0);
      await p.click('button', 'Take 3 off');
      await p.shows('3 taken off an entry of 31 January 2027.');
      await p.shows(/7\s+saved at 10:00/);
      assert.equal(await p.focused(), '31 January 2027');
      assert.deepEqual(s.ledger(), [10, -3]);
      await p.click('link', 'History');
      await p.shows(/Your lifetime total\s+7/);
      await p.shows(/31 January 2027 \(today\)\s+7/);
      assert.doesNotMatch(await p.text(), /taken off/);
      await p.click('link', /^31 January/);
      await p.correct(7);
      await p.shows('Nothing left to correct');
      assert.deepEqual(s.ledger(), [10, -3, -7]);
      assert.deepEqual(p.said, []);
    }),

    page('only a whole number from 1 to what is left can be entered, and cancelling changes nothing', async (p, s) => {
      await p.click('button', /^Correct the entry of/);
      for (const wrong of ['', '0', '11', '2.5', '-1', '1e1']) {
        await p.evaluate('document.querySelector("dialog input").select()');
        if (wrong) await p.type(wrong);
        await p.click('button', 'Continue');
        await p.shows('Enter a whole number from 1 to 10.');
      }
      await p.click('button', 'Cancel');
      await until(async () => (await p.focused()) === 'Correct', 'the focus to go back');
      await p.fill(3);
      await p.click('button', 'Cancel');
      await until(async () => (await p.focused()) === 'Correct', 'the focus to go back');
      assert.deepEqual([p.sent(), s.ledger()], [0, [10]]);
    }),

    page('more than is left by now is refused by the server, with the reason, and the entry is read again', async (p, s) => {
      await p.fill(5);
      await s.correct(s.first, 8);
      await p.click('button', 'Take 5 off');
      await p.shows('5 not taken off an entry of 31 January 2027. Less than that is left of it.');
      await p.shows(/2\s+saved at 10:00/);
      assert.deepEqual(s.ledger(), [10, -8]);
    }),

    page('a double press or a held key makes one correction', async (p, s) => {
      await p.correct(2, { times: 2 });
      await p.shows(/8\s+saved at 10:00/);
      await p.click('button', /^Correct the entry of/);
      await p.type('3');
      await p.key('Enter');
      for (let i = 0; i < 5; i += 1) await p.key('Enter', { autoRepeat: true });
      await p.shows('5 will be left');
      assert.equal(p.sent(), 1);
      await p.key('Tab');
      await p.key('Enter');
      for (let i = 0; i < 5; i += 1) await p.key('Enter', { autoRepeat: true });
      await p.shows(/5\s+saved at 10:00/);
      await p.click('button', /^Correct the entry of/);
      await p.type('1');
      await p.click('button', 'Continue', { times: 2, double: true });
      await p.shows('4 will be left');
      await p.click('button', 'Take 1 off', { second: true }); // the second click of a double press on Continue landing here
      await p.click('button', 'Take 1 off');
      await p.shows(/4\s+saved at 10:00/);
      assert.deepEqual(s.ledger(), [10, -2, -3, -1]);
    }),

    page('a lost answer locks the entry, also after closing the page and in a second tab, until it is known; once in the ledger', async (p, s) => {
      await p.meet(CORRECTIONS, 'lose the answer');
      await p.correct(3);
      await p.locked(3);
      await until(() => s.ledger().length === 2, 'the server to have it');
      assert.doesNotMatch(await p.text(), /taken off an entry/);
      await p.reload();
      await p.locked(3);
      const other = await p.tab();
      await other.shows('3 taken off an entry of 31 January 2027.');
      await p.meet(CORRECTIONS, null);
      await p.click('button', 'Check again');
      await p.shows(/7\s+saved at 10:00/);
      await p.find('button', /^Correct the entry of 7/);
      assert.equal(await p.focused(), '31 January 2027');
      assert.deepEqual(s.ledger(), [10, -3]);
    }),

    page('what is held of a correction is kept apart from the counts, and holds only what is needed', async (p) => {
      await p.click('link', 'Count');
      await p.click('button', 'Tap to count one');
      await p.shows(/Not submitted\s+1\s/);
      await p.click('link', 'History');
      await p.click('link', /^31 January/);
      await p.meet(CORRECTIONS, 'lose the answer');
      await p.correct(3);
      await p.locked(3);
      const held = await p.evaluate(`(async () => {
        const ask = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
        const all = {};
        for (const { name } of await indexedDB.databases()) all[name] = await ask((await ask(indexedDB.open(name))).transaction('counts').objectStore('counts').getAll());
        return all;
      })()`);
      assert.deepEqual(Object.keys(held).sort(), ['global-salawat', 'global-salawat-corrections']);
      const [{ account, items }, ...more] = held['global-salawat-corrections'];
      assert.deepEqual([account, items.map((i) => [Object.keys(i).sort(), i.units, i.date]), more], ['made-up-person', [[['date', 'opId', 'submissionId', 'units'], 3, '2027-01-31']], []]);
      assert.equal(held['global-salawat'][0].items.length, 1);
      await p.click('link', 'Count');
      await p.shows(/Not submitted\s+1\s/);
    }),

    page('a second tab that does not know of it yet can’t start another', async (p, s) => {
      const other = await p.tab();
      await other.find('button', /^Correct the entry of/);
      await p.meet(CORRECTIONS, { status: 503, body: { code: 'STORAGE_TRANSIENT' } });
      await p.fill(3);
      await other.click('button', /^Correct the entry of/);
      await other.type('4');
      await other.click('button', 'Continue');
      await p.click('button', 'Take 3 off');
      await p.locked(3);
      await other.click('button', 'Take 4 off');
      await other.shows('Another correction of this entry is still being checked');
      await other.click('button', 'Cancel');
      await other.shows('3 being taken off.');
      assert.equal(other.asked.filter((url) => url.endsWith(CORRECTIONS)).length, 0);
      assert.deepEqual(s.ledger(), [10, -3]);
    }),

    page('it is tried again when the app is looked at again and when it is back online', async (p, s) => {
      for (const [number, back] of [[1, async () => { await p.lookAway(); await p.lookBack(); }], [2, async () => { await p.offline(true); await p.offline(false); }]]) {
        await p.meet(CORRECTIONS, 'lose the answer');
        await p.correct(number);
        await p.locked(number);
        await p.meet(CORRECTIONS, null);
        await back();
        await p.shows(`${number} taken off an entry of 31 January 2027.`);
      }
      assert.deepEqual(s.ledger(), [10, -1, -2]);
    }),

    page('an answer that is not the server’s own keeps it locked; signed out says so', async (p, s) => {
      await p.meet(CORRECTIONS, { status: 404, body: 'Not found' });
      await p.correct(3);
      await p.locked(3);
      await p.meet(CORRECTIONS, { status: 401, body: { code: 'UNAUTHENTICATED' } });
      await p.click('button', 'Check again');
      await p.shows('Sign in again to finish it.');
      await p.locked(3);
      await p.meet(CORRECTIONS, null);
      await p.click('button', 'Check again');
      await p.shows(/7\s+saved at 10:00/);
      assert.deepEqual(s.ledger(), [10, -3]);
    }),

    page('if the device can’t keep it, it is not sent; offline, it says it needs a connection', async (p, s) => {
      await p.fill(3);
      await p.evaluate("IDBDatabase.prototype.transaction = () => { throw new DOMException('full', 'QuotaExceededError'); }");
      await p.click('button', 'Take 3 off');
      await p.shows('This device couldn’t keep the correction, so it wasn’t sent.');
      await p.reload();
      await p.fill(3);
      await p.offline(true);
      await p.click('button', 'Take 3 off');
      await p.shows('You need to be online to correct an entry.');
      await p.offline(false);
      assert.deepEqual([p.sent(), s.ledger()], [0, [10]]);
      await p.click('button', 'Take 3 off');
      await p.shows(/7\s+saved at 10:00/);
    }),

    page('a refusal is told on Home and Count too, until it has been read in History', async (p) => {
      await p.meet(CORRECTIONS, 'lose the answer');
      await p.correct(3);
      await p.locked(3);
      await p.click('link', 'Home');
      await p.shows('Your lifetime total');
      await p.meet(CORRECTIONS, { status: 409, body: { code: 'MONTH_CLOSED' } });
      await p.lookAway();
      await p.lookBack();
      await p.shows('A correction was not saved.');
      await p.click('link', 'Count');
      await p.find('heading', 'Count');
      await p.shows('A correction was not saved.');
      await p.click('link', 'See why');
      await p.shows('3 not taken off an entry of 31 January 2027. That month can no longer be changed.');
      assert.doesNotMatch(await p.text(), /A correction was not saved/);
      await p.evaluate("globalThis.flash = false; new MutationObserver(() => { if (document.querySelector('h1').textContent === 'Home' && document.body.textContent.includes('A correction was not saved')) globalThis.flash = true; }).observe(document.body, { childList: true, subtree: true, characterData: true })");
      await p.click('link', 'Home');
      await p.shows('Your lifetime total');
      assert.doesNotMatch(await p.text(), /A correction was not saved/);
      await p.find('heading', 'Home');
      assert.equal(await p.evaluate('globalThis.flash'), false, 'FLASH');
    }),

    page('one correction takes off no more than the limit for one', async (p) => {
      const session = await p.evaluate("fetch('/v1/session').then((r) => r.json())");
      await p.meet('/v1/session', { status: 200, body: { ...session, settings: { ...session.settings, MAX_UNITS_PER_OP: 4 } } });
      await p.reload();
      await p.click('button', /^Correct the entry of/);
      await p.type('5');
      await p.click('button', 'Continue');
      await p.shows('Enter a whole number from 1 to 4.');
    }),

    page('if the device can’t be read, it says so and shows nothing old', async (p) => {
      await p.meet(CORRECTIONS, 'lose the answer');
      await p.correct(3);
      await p.locked(3);
      await p.evaluate("{ const p = IDBDatabase.prototype; globalThis.real = p.transaction; p.transaction = () => { throw new DOMException('broken', 'UnknownError'); }; }");
      await p.lookAway();
      await p.lookBack();
      await p.shows('This device can’t show whether a correction is still being checked.');
      await p.shows('saved at 10:00');
      assert.doesNotMatch(await p.text(), /being taken off/);
      await p.evaluate('IDBDatabase.prototype.transaction = real');
      await p.click('button', 'Try again');
      await p.locked(3);
    }),

    page('an answer that comes twice is shown once', async (p, s) => {
      await p.evaluate("late['/v1/corrections'] = [500, 900]; 0");
      await p.correct(3);
      await p.shows('3 being taken off.');
      await p.lookAway();
      await p.lookBack();
      await until(() => p.evaluate("late['/v1/corrections'].length === 0"), 'both to be answered');
      await new Promise((go) => { setTimeout(go, 1000); });
      assert.equal((await p.text()).split('3 taken off an entry').length, 2);
      assert.deepEqual([p.sent(), s.ledger(), p.said], [2, [10, -3], []]);
    }, { before: LATE }),

    page('an old answer of a day never replaces a newer one, and no day shows the entries of another', async (p, s) => {
      await p.shows('saved at 10:00');
      await p.evaluate("late['/entries'] = [700]; 0");
      await p.lookAway();
      await p.lookBack();
      await until(() => p.evaluate("late['/entries'].length === 0"), 'the slow one to be asked');
      await s.add(25);
      await p.lookAway();
      await p.lookBack();
      await p.shows(/25\s+saved at/);
      await new Promise((go) => { setTimeout(go, 800); });
      assert.match(await p.text(), /25\s+saved at/);
      await p.evaluate("late['/entries'] = [700]; location.hash = 'day/2027-01-30'");
      await p.find('heading', '30 January 2027');
      assert.doesNotMatch(await p.text(), /saved at/);
      await p.shows('No saved counts on this day.');
    }, { before: LATE }),

    page('an entry counted in this month because its own had closed says so', async (p) => {
      await p.shows('saved at 10:00');
      await p.meet('/entries?*', { status: 200, body: { entries: [{ submission_id: 'x', units: 10, accepted_at: '2027-01-31T10:00:00.000Z', late_attribution: true }] } });
      await p.lookAway();
      await p.lookBack();
      await p.shows('saved at 10:00, counted on this day because its own month had closed');
    }),

    page('if the button of a question has gone meanwhile, the focus goes to the heading', async (p) => {
      await p.click('button', /^Correct the entry of/);
      await p.find('textbox', FIELD);
      await p.evaluate("document.querySelector('main .list').dataset.old = 1");
      await p.lookAway();
      await p.lookBack();
      await until(() => p.evaluate("document.querySelector('main .list') && !document.querySelector('main .list').dataset.old"), 'the list to be drawn again');
      await p.click('button', 'Cancel');
      await until(async () => (await p.focused()) === '31 January 2027', 'the focus to go to the heading');
    }),

    page('an unanswered correction of last month’s entry has its own words in History, and ends there', async (p, s) => {
      await p.meet(CORRECTIONS, 'lose the answer');
      await p.correct(3);
      await p.locked(3);
      await p.click('link', 'History');
      await p.shows('3 being taken off an entry of 31 January 2027.');
      assert.doesNotMatch(await p.text(), /can’t show it/);
      s.clock.now += DAY;
      await p.moveClock(DAY);
      await p.lookAway();
      await p.lookBack();
      await p.shows('This month’s list can’t show it.');
      await p.locked(3);
      await p.meet(CORRECTIONS, null);
      await p.click('button', 'Check again');
      await p.shows('3 taken off an entry of 31 January 2027.');
      await p.shows(/Your lifetime total\s+7/);
      assert.doesNotMatch(await p.text(), /being taken off/);
      assert.deepEqual(s.ledger(), [10, -3]);
    }),
  ]);
});
