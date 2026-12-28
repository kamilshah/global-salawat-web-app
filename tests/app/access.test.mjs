// Whether everybody can use the screens, and whole journeys against the ledger (#106, PR 4). Synthetic data only.
// WCAG 2.2 AA is a yardstick here, not an approved target (D12).
import assert from 'node:assert/strict';
import test from 'node:test';
import { dump } from '../db/lib/database.mjs';
import { findBrowser } from '../client/lib/chromium.mjs';
import { audit, focus } from './lib/audit.mjs';
import { NOW, buildApp, chrome, deviceClock, only, serve, until } from './lib/page.mjs';

const HOUR = 3_600_000;
const TAP = 'Tap to count one';
const FIELD = 'How many to take off?';
const SUBMISSIONS = '/v1/submissions';
const CORRECTIONS = '/v1/corrections';
const binary = findBrowser();

test('For everybody', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 3 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });
  const page = (name, run, options = {}) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    s.units = () => dump(s.sqlite).ledger.map((r) => r.units);
    const p = await browser.open(s.url, { before: deviceClock(NOW), ...options });
    await p.shows('Test version');
    p.go = async (hash, words) => { await p.evaluate(`location.hash = '${hash}'`); await p.shows(words); };
    /** The attempt under way has ended without an answer, so that what is set next is met by the next one. */
    p.unanswered = () => until(async () => (await p.tree()).some((n) => n.role === 'button' && n.name === 'Check again' && !n.disabled), 'the attempt to end');
    p.back = async () => { await p.lookAway(); await p.lookBack(); };
    /**
     * Time passes for the server and the device. Within a second the app sees by itself that the clock went on, and reads its
     * numbers again. A click at that moment can hit a list that is just being taken away, so this waits until it has happened.
     */
    p.pass = async (ms) => {
      const reads = () => p.asked.filter((url) => url.endsWith('/v1/me/totals')).length;
      const before = reads();
      s.clock.now += ms;
      await p.moveClock(ms);
      await until(() => reads() > before, 'the app to see that time has passed');
      await p.back();
    };
    /** Presses Tab until the focus is on the control with this name. Each stop on the way must be seen. */
    p.tabTo = async (name, more = {}) => {
      for (let i = 0; i < 40; i += 1) {
        await p.key('Tab', more);
        const at = await p.evaluate(`(${focus})()`);
        if (at.tag !== 'BODY') assert.deepEqual([at.name, at.ring, at.hidden], [at.name, true, false]);
        if (name instanceof RegExp ? name.test(at.name) : at.name === name) return;
      }
      assert.fail(`Tab never reaches "${name}"`);
    };
    p.press = async (name, key = 'Enter') => { await p.tabTo(name); await p.key(key); };
    await run(p, s);
  });

  /** Goes through every screen, message and question of the app, and calls look(where) at each. */
  async function everything(p, s, look) {
    await p.shows('You haven’t counted yet');
    await look('Home without counts');
    await p.go('history', 'No saved counts this month yet.');
    await look('History without counts');
    await p.go('count', 'Not submitted');
    await look('Count without counts');
    await p.click('button', 'Submit this number');
    await p.shows('Enter a whole number');
    await p.click('button', TAP);
    await p.shows('Submit 1');
    await look('Count with a wrong number');
    await p.pass(13 * HOUR);
    await p.shows('Submit it soon');
    await look('Count with a reminder');
    await p.go('home', '1 not submitted.');
    await p.shows('You haven’t counted yet');
    await look('Home with one not submitted');
    await p.go('count', 'Submit it soon');
    await p.click('textbox', 'How many?');
    await p.type('1000');
    await p.click('button', 'Submit this number');
    await p.shows(/Saved today\s+1,000/);
    await p.meet(SUBMISSIONS, 'lose the answer');
    await p.click('button', 'Submit 1');
    await p.shows('the app keeps trying');
    await look('Count while waiting');
    await p.go('home', '1 submitted, not saved.');
    await p.shows('Your lifetime total');
    await look('Home with a note');
    await p.go('count', 'Not submitted');
    await p.meet(SUBMISSIONS, { status: 400, body: { code: 'VALIDATION_FAILED' } });
    await p.back();
    await p.shows('won’t be tried again');
    await look('Count with one that was refused');
    await p.click('button', 'Remove 1');
    await p.find('button', 'Keep it');
    await look('the question before removing');
    await p.click('button', 'Remove');
    await p.shows('Everything submitted is saved.');
    await p.meet(SUBMISSIONS, null);
    await p.go('history', '31 January 2027 (today)');
    await look('History');
    await p.click('link', /^31 January/);
    await p.click('button', /^Correct the entry of 1,000/);
    await p.find('textbox', FIELD);
    await p.click('button', 'Continue');
    await p.shows('Enter a whole number');
    await look('Correct with a wrong number');
    await p.click('textbox', FIELD);
    await p.type('999');
    await p.click('button', 'Continue');
    await p.shows('1 will be left');
    await look('the question before correcting');
    await p.meet(CORRECTIONS, { status: 503, body: {} });
    await p.click('button', 'Take 999 off');
    await p.shows('999 being taken off.');
    await look('a day with a correction that is not answered');
    await p.go('history', 'being taken off an entry');
    await look('History with a correction that is not answered');
    await p.unanswered();
    await p.meet(CORRECTIONS, { status: 422, body: { code: 'LIMIT_EXCEEDED' } });
    await p.go('home', 'Your lifetime total');
    await p.back();
    await p.shows('A correction was not saved.');
    await p.shows('Your lifetime total');
    await look('Home with a refused correction');
    await p.go('history', 'Less than that is left of it.');
    await p.shows('Your lifetime total');
    await look('History with a refused correction');
    await p.meet(CORRECTIONS, null);
    await p.meet('/totals', { status: 500, body: {} });
    await p.back();
    await p.shows('Your history can’t be loaded.');
    await look('History that can’t be read');
    await p.go('home', 'Your totals can’t be loaded.');
    await look('Home that can’t be read');
  }

  await Promise.all([
    ...[
      ['in light', {}, ''],
      ['in dark', { dark: true }, ''],
      ['320 pixels wide', { width: 320, height: 640 }, ''],
      ['at 200% text size', {}, 'addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; });'],
      ['at 200% text size with wide letters', {}, 'addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = "200%"; document.documentElement.style.letterSpacing = "0.05em"; });'], // some devices have a wider font
      ['on a wide screen', { width: 1200, height: 800 }, ''],
    ].map(([name, options, before]) => page(`every screen ${name}: contrast, sizes, names, and nothing cut off`, async (p, s) => {
      const wrong = [];
      await everything(p, s, async (where) => {
        for (const what of await p.evaluate(`(${audit})()`)) wrong.push(`${where}: ${what}`);
        const tree = await p.tree();
        for (const n of tree) if (['button', 'link', 'textbox', 'image', 'dialog', 'heading', 'navigation'].includes(n.role) && !n.name) wrong.push(`${where}: a ${n.role} without a name`);
        if (tree.filter((n) => n.role === 'heading' && n.level === 1).length !== (tree.some((n) => n.role === 'dialog') ? 0 : 1)) wrong.push(`${where}: not one main heading`);
        // At the very end of the page, the navigation at the bottom covers nothing.
        const covered = !tree.some((n) => n.role === 'dialog') && await p.evaluate(`(() => { const nav = document.querySelector('nav'); if (getComputedStyle(nav).position !== 'fixed') return false; scrollTo(0, 1e6); const last = document.querySelector('main').lastElementChild.getBoundingClientRect().bottom; const top = nav.getBoundingClientRect().top; scrollTo(0, 0); return last > top; })()`);
        if (covered) wrong.push(`${where}: the navigation covers the end of the page`);
      });
      assert.deepEqual(wrong, []);
    }, { ...options, before: deviceClock(NOW) + before })),

    page('with the keyboard alone: count, submit, type a number, correct it and remove one, with the focus always seen', async (p, s) => {
      await p.press('Count Salawat');
      await p.shows('Not submitted');
      await p.press(TAP, ' ');
      await p.shows('Submit 1');
      await p.key('Enter');
      await p.shows('Submit 2');
      await p.press('Remove one');
      await p.shows('Submit 1');
      await p.tabTo('Submit 1', { modifiers: 8 }); // Shift and Tab: back
      await p.key('Enter');
      await p.shows(/Saved today\s+1\s/);
      await p.tabTo('How many?');
      await p.type('20');
      await p.key('Enter');
      await p.shows(/Saved today\s+21\s/);
      await p.press('History');
      await p.shows('Your lifetime total');
      await p.press(/^31 January 2027/);
      await p.shows('saved at');
      await p.press(/^Correct the entry of 20/);
      await p.find('textbox', FIELD);
      await p.type('5');
      await p.key('Enter');
      await p.shows('15 will be left');
      await p.press('Take 5 off');
      await p.shows('5 taken off an entry');
      await p.shows(/15\s+saved at/);
      await p.press(/^Correct the entry of 15/);
      await p.find('textbox', FIELD);
      await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
      await until(async () => /^Correct the entry of 15/.test((await p.evaluate(`(${focus})()`)).name), 'the focus to go back to where it was');
      await until(() => p.evaluate("!document.querySelector('dialog')"), 'the question to be gone');
      await p.press('Count');
      await p.shows('Not submitted');
      await p.meet(SUBMISSIONS, { status: 400, body: { code: 'VALIDATION_FAILED' } });
      await p.tabTo('How many?');
      await p.type('7');
      await p.key('Enter');
      await p.shows('won’t be tried again');
      await p.press('Remove 7');
      await p.find('button', 'Keep it');
      await p.press('Remove');
      await p.shows('Everything submitted is saved.');
      assert.equal((await p.evaluate(`(${focus})()`)).name, 'On this device');
      assert.deepEqual(s.units(), [1, 20, -5, 7]); // the answer for 7 was changed on the way, so the server has it
    }, { height: 600 }),

    page('what is wrong and what was saved is told to assistive technology', async (p) => {
      const told = (role, words) => until(() => p.evaluate(`[...document.querySelectorAll('[role=${role}]')].some((e) => e.textContent.includes(${JSON.stringify(words)}))`), `${role}: ${words}`);
      /** What the marked field says is wrong with it. */
      const reason = () => p.evaluate("document.getElementById(document.querySelector('[aria-invalid=true]').getAttribute('aria-describedby'))?.textContent ?? ''");
      await p.go('count', 'Not submitted');
      await told('status', 'Everything submitted is saved.');
      await p.click('button', 'Submit this number');
      await told('alert', 'Enter a whole number');
      const field = await p.find('textbox', 'How many?');
      assert.equal(field.invalid, 'true');
      assert.match(await reason(), /^Enter a whole number/);
      await p.click('textbox', 'How many?');
      await p.type('10');
      await p.click('button', 'Submit this number');
      await p.shows(/Saved today\s+10\s/);
      await p.go('day/2027-01-31', 'saved at 10:00');
      await p.click('button', /^Correct the entry of/);
      await p.type('0');
      await p.click('button', 'Continue');
      await told('alert', 'Enter a whole number');
      assert.match(await reason(), /^Enter a whole number/);
      await p.evaluate("document.querySelector('dialog input').select()");
      await p.type('3');
      await p.click('button', 'Continue');
      await p.click('button', 'Take 3 off');
      await told('status', '3 taken off an entry');
      assert.equal(await p.evaluate('document.documentElement.lang'), 'en');
    }),

    page('a person who asks for less motion gets none', async (p) => {
      await p.go('count', 'Not submitted');
      const still = () => p.evaluate(`[...document.querySelectorAll('*')].every((e) => { const c = getComputedStyle(e); return c.transform === 'none' && parseFloat(c.transitionDuration) === 0 && c.animationName === 'none'; })`);
      const pressed = async (type) => { const { node } = await p.find('button', TAP); const { model: { content: q } } = await p.send('DOM.getBoxModel', { backendNodeId: node }); await p.send('Input.dispatchMouseEvent', { type, x: (q[0] + q[4]) / 2, y: (q[1] + q[5]) / 2, button: 'left', clickCount: 1 }); };
      await pressed('mousePressed');
      assert.equal(await still(), false); // so the next line measures something
      await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      assert.equal(await still(), true);
      await pressed('mouseReleased');
    }),

    page('a whole month end: after each step every screen agrees with the ledger', async (p, s) => {
      const day = (units, date) => ({ units, date });
      /** What Home, Count, History and each day say, against what the ledger holds. */
      const agree = async (lifetime, today, ...days) => {
        const rows = dump(s.sqlite).ledger;
        assert.equal(rows.reduce((sum, r) => sum + r.units, 0), lifetime);
        for (const { units, date } of days) assert.equal(rows.filter((r) => r.attributed_local_date === date).reduce((sum, r) => sum + r.units, 0), units, date);
        await p.go('home', new RegExp(`Today\\s+${today}\\s+Saved[\\s\\S]*Your lifetime total\\s+${lifetime}\\s`));
        await p.go('count', new RegExp(`Saved today\\s+${today}\\s`));
        await p.go('history', new RegExp(`Your lifetime total\\s+${lifetime}\\s`));
        const shown = await p.evaluate("[...document.querySelectorAll('main .item')].map((a) => [a.hash.slice(5), a.querySelector('strong').textContent])");
        assert.deepEqual(shown, days.map(({ units, date }) => [date, String(units)]));
        for (const { units, date } of days) {
          await p.go(`day/${date}`, 'saved at');
          await until(async () => (await p.evaluate("[...document.querySelectorAll('main .units')].reduce((sum, e) => sum + Number(e.textContent), 0)")) === units, `the entries of ${date} to add up to ${units}`);
        }
      };
      const correct = async (date, units, press = async () => {}) => {
        await p.go(`day/${date}`, 'saved at');
        await p.click('button', /^Correct the entry of/);
        await p.find('textbox', FIELD);
        await p.type(String(units));
        await p.click('button', 'Continue');
        await press();
        await p.click('button', `Take ${units} off`);
      };
      const [jan, feb] = ['2027-01-31', '2027-02-01'];

      await p.go('count', 'Not submitted');
      await p.click('button', TAP, { times: 12 });
      await p.click('button', 'Remove one');
      await p.click('button', 'Submit 11');
      await p.shows(/Saved today\s+11\s/);
      await agree(11, 11, day(11, jan));

      await correct(jan, 4);
      await p.shows('4 taken off');
      await agree(7, 7, day(7, jan));

      await p.go('count', 'Not submitted');
      await p.meet(SUBMISSIONS, 'lose the answer');
      await p.click('textbox', 'How many?');
      await p.type('30');
      await p.click('button', 'Submit this number');
      await p.shows('the app keeps trying');
      assert.match(await p.text(), /Saved today\s+7\s/);
      await p.meet(SUBMISSIONS, null);
      await p.shows(/Saved today\s+37\s/);
      await agree(37, 37, day(37, jan));

      await correct(jan, 5, () => p.meet(CORRECTIONS, 'lose the answer'));
      await p.shows('5 being taken off.');
      await p.unanswered();
      await p.meet(CORRECTIONS, null);
      await p.reload();
      await p.shows('5 taken off');
      await agree(32, 32, day(32, jan));

      await p.go('count', 'Not submitted');
      await p.click('button', TAP, { times: 3 });
      await p.shows('Submit 3');
      await p.pass(14 * HOUR + 60_000); // one minute after midnight
      await p.shows(/Saved today\s+0\s/);
      await p.click('button', TAP, { times: 2 });
      await p.shows('Submit 5');
      await p.click('button', 'Submit 5');
      await p.shows('Everything submitted is saved.');
      await until(() => s.units().length === 6, 'both days to be in the ledger'); // the three keep their day, 31 January
      const rows = dump(s.sqlite).ledger.map((r) => [r.units, r.attributed_local_date]);
      assert.deepEqual(rows.slice(-2).sort(), [[2, feb], [3, jan]]);
      await agree(37, 2, day(2, feb));
      assert.deepEqual(p.said.filter((line) => !/Failed to load resource/.test(line)), []);
    }),
  ]);
});
