// Counting for a group on Count, what is refused for it, and groups in History, in a real browser (#134 scope 7 to 9). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { LAYOUTS, acting, another, handy, rowsOf } from './lib/groups.mjs';
import { NOW, PERSON, buildApp, chrome, deviceClock, only, serve, until } from './lib/page.mjs';

const HOUR = 3_600_000;
const LONG = 'W'.repeat(40);
const TAP = 'Tap to count one';
const FIELD = 'Everything you count goes into';
const binary = findBrowser();

test('Counting for a group', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)', concurrency: 4 }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  t.after(async () => { await browser.close(); remove(); });

  /** PERSON is a member of "Harbour Walk" (s.group) and "Amber Walk" (s.second), both of somebody else. at(s): the address. */
  const page = (name, run, { at = () => 'count', before = () => {}, member = true, script = '', ...options } = {}) => only(t, name, async (t) => {
    const s = await serve(dist);
    t.after(s.close);
    s.rows = rowsOf(s);
    [s.me, s.other] = [acting(s, s.headers), another(s, 9)];
    [s.group, s.second] = [await s.other.create('Harbour Walk'), await s.other.create('Amber Walk')];
    if (member) for (const id of [s.group, s.second]) await s.me.join(await s.other.link(id));
    const names = new Map([[s.group, 'Harbour'], [s.second, 'Amber'], [null, null]]);
    s.ledger = () => s.rows(`SELECT units, group_id FROM ledger WHERE account_id = '${PERSON.id}' ORDER BY id`).map((r) => [r.units, names.get(r.group_id)]);
    s.remove = async () => {
      const [{ ref }] = s.rows(`SELECT ref FROM group_members WHERE group_id = '${s.group}' AND account_id = '${PERSON.id}'`);
      await s.other.change('remove', { group: s.group, member: ref });
    };
    await before(s);
    const p = handy(await browser.open(`${s.url}/#${at(s)}`, { ...options, before: deviceClock(NOW) + script }));
    p.choices = () => p.evaluate("[...(document.querySelector('#group')?.options ?? [])].map((o) => (o.selected ? '> ' : '') + o.textContent)");
    p.choose = async (id) => { await p.find('combobox', FIELD); await until(() => p.evaluate(`!!document.querySelector('#group option[value="${id}"]')`), 'the group in the list'); await p.evaluate(`(() => { const s = document.querySelector('#group'); s.value = '${id}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); };
    p.enter = async (number) => { await p.click('textbox', 'How many?'); await p.type(String(number)); await p.click('button', /^Submit this number/); };
    /** Pixels between the list of groups, or a button, and Submit under it, so that no press lands on the wrong one. */
    p.space = (words) => p.evaluate(`(() => { const all = [...document.querySelectorAll('main button')]; const above = ${words ? `all.find((b) => b.textContent === '${words}')` : "document.querySelector('#group')"}; return all.find((b) => /^Submit/.test(b.textContent)).getBoundingClientRect().top - above.getBoundingClientRect().bottom; })()`);
    p.saved = (n) => p.shows(new RegExp(`Saved today\\s+${n}\\s`));
    p.pass = async (ms) => { s.clock.now += ms; await p.moveClock(ms); await p.again(); };
    await run(p, s);
    assert.ok(!p.asked.some((url) => url.includes(s.group)), 'the group was asked for in an address');
    assert.deepEqual(p.said.filter((line) => !line.startsWith('Failed to load resource')), []);
  });

  await Promise.all([
    page('tapping and typing are one card, which says first where both go, and both buttons name it', async (p, s) => {
      await p.find('combobox', FIELD);
      await p.shows('Tapped and typed numbers both go to the one chosen here, and always to your own total.');
      await p.find('button', 'Submit this number');
      const inOne = "(() => { const card = document.querySelector('#group').closest('section'); return ['.tap', '#units', '.tally'].map((part) => card.contains(document.querySelector('main ' + part))); })()";
      assert.deepEqual(await p.evaluate(inOne), [true, true, true]);
      assert.ok(await p.evaluate("document.querySelector('#group').getBoundingClientRect().bottom <= document.querySelector('.tap').getBoundingClientRect().top"), 'the choice is above the tap button');
      await p.choose(s.group);
      await p.click('button', TAP);
      await p.find('button', 'Submit 1 to Harbour Walk');
      await p.find('button', 'Submit this number to Harbour Walk');
      await p.fits('one card');
    }),

    ...[
      ['the groups come', true, {}],
      ['the groups can’t be read', false, {}],
      ['the chosen group comes', true, { at: (s) => `count.${s.group}` }],
      ['the chosen group can’t be read', false, { at: (s) => `count.${s.group}` }],
      ['somebody without a group is answered', true, { member: false }],
      ['the groups come, on a narrow screen with large text', true, { width: 320, at: (s) => `count.${s.group}` }],
    ].map(([when, answered, options]) => page(`the tap button stays where it is when ${when}`, async (p) => {
      const top = () => p.evaluate("Math.round(document.querySelector('.tap').getBoundingClientRect().top + scrollY)");
      await p.find('button', TAP);
      const before = await top();
      await p.evaluate(`answer(${answered})`);
      if (!answered) await p.shows('can’t be loaded');
      else await until(() => p.evaluate("!document.querySelector('main').innerText.includes('Loading your groups')"), 'the groups');
      await p.shows(/Saved today\s+0/);
      assert.equal(await top(), before);
    }, { ...options, script: "{ const real = fetch; window.held = new Promise((go) => { window.answer = go; }); window.fetch = (url, ...more) => (String(url).endsWith('/v1/groups') ? window.held.then((ok) => (ok ? real(url, ...more) : Promise.reject(new TypeError('made up')))) : real(url, ...more)); }" })),

    page('on the buttons there is a space before the group’s name', async (p, s) => {
      await p.choose(s.group);
      await p.click('button', TAP);
      await p.find('button', 'Submit 1 to Harbour Walk');
      const gaps = await p.evaluate(`[...document.querySelectorAll('main button bdi')].map((name) => {
        const walk = document.createTreeWalker(name.closest('button'), NodeFilter.SHOW_TEXT);
        let before; for (let n = walk.nextNode(); n && !name.contains(n); n = walk.nextNode()) if (n.textContent.trim()) before = n;
        const word = document.createRange(); const end = before.textContent.trimEnd().length; word.setStart(before, end - 1); word.setEnd(before, end);
        return name.getBoundingClientRect().left - word.getBoundingClientRect().right;
      })`);
      assert.equal(gaps.length, 2);
      assert.ok(gaps.every((gap) => gap > 2), String(gaps));
    }, { width: 1200, height: 900 }),

    page('nothing is chosen beforehand; the choice at Submit is for all of it, and for a typed number', async (p, s) => {
      await until(async () => (await p.choices()).length === 3, 'the groups');
      assert.deepEqual(await p.choices(), ['> Personal only', 'Amber Walk', 'Harbour Walk']);
      await p.shows('Goes to: Personal only');
      await p.fits('the choice');
      assert.ok(await p.space() >= 8);
      await p.click('button', TAP, { times: 2 });
      await p.choose(s.group);
      await p.click('button', TAP);
      await p.shows('Goes to: Harbour Walk');
      await p.click('button', /^Submit 3/);
      await p.saved(3);
      await p.enter(20);
      await p.saved(23);
      await p.choose('');
      await p.enter(4);
      await p.saved(27);
      await p.choose(s.second);
      await p.enter(4); // the same number for another group is another count
      await p.saved(31);
      assert.deepEqual(s.ledger(), [[3, 'Harbour'], [20, 'Harbour'], [4, null], [4, 'Amber']]);
      await p.click('link', 'Home');
      await p.click('link', 'Count');
      await p.find('combobox', FIELD);
      assert.equal((await p.choices())[0], '> Personal only');
    }),

    page('a number that was typed before the group is chosen goes to the group that is chosen when it is submitted', async (p, s) => {
      await p.click('textbox', 'How many?');
      await p.type('7');
      await p.choose(s.group);
      await p.click('button', /^Submit this number/);
      await p.saved(7);
      assert.deepEqual(s.ledger(), [[7, 'Harbour']]);
    }),

    page('the same number for another group is another count, also while the first is still being stored', async (p, s) => {
      await p.choose(s.group);
      await p.shows('Everything submitted is saved.');
      await p.evaluate("{ let open; const gate = new Promise((go) => { open = go; }); globalThis.release = open; Object.defineProperty(IDBTransaction.prototype, 'oncomplete', { set(done) { this.addEventListener('complete', () => gate.then(done)); } }); } true");
      await p.enter(5);
      await p.choose('');
      await p.shows('Goes to: Personal only');
      await p.click('button', 'Submit this number');
      await p.evaluate('release()');
      await p.saved(10);
      assert.deepEqual(s.ledger(), [[5, 'Harbour'], [5, null]]);
    }),

    page('from the page of a group, that group is chosen', async (p, s) => {
      await p.click('link', 'Count for this group');
      await p.find('heading', 'Count');
      await until(async () => (await p.choices()).includes('> Harbour Walk'), 'the group to be chosen');
      await p.click('button', TAP);
      await p.click('button', /^Submit 1/);
      await p.saved(1);
      assert.deepEqual(s.ledger(), [[1, 'Harbour']]);
    }, { at: (s) => `group.${s.group}` }),

    page('somebody without a group has only their own total to choose', async (p) => {
      await p.saved(0);
      await until(() => p.asked.some((url) => url.endsWith('/v1/groups')), 'the groups to be read');
      await p.click('button', TAP);
      await p.shows(/Not submitted\s+1\s/);
      assert.deepEqual([await p.choices(), (await p.text()).includes('Goes to')], [['> Personal only'], false]);
    }, { member: false }),

    page('a group that can’t be known is never counted for by mistake, nor quietly left out', async (p, s) => {
      await p.shows('Your groups can’t be loaded');
      assert.ok(await p.space('Load them again') >= 8);
      await p.click('button', TAP);
      await p.shows(/Not submitted\s+1\s/);
      for (const name of ['Submit 1', 'Submit this number']) assert.equal((await p.find('button', name)).disabled, true, name);
      await p.fits('not loaded');
      await p.block();
      await p.click('button', 'Load them again');
      await until(async () => (await p.choices()).includes('> Harbour Walk'), 'the group to be chosen');
      await p.block('*/v1/groups'); // once known it stays chosen, also without a connection
      await p.again();
      await p.click('button', /^Submit 1/);
      await p.saved(1);
      assert.deepEqual(s.ledger(), [[1, 'Harbour']]);
    }, { at: (s) => `count.${s.group}`, script: "{ const real = fetch; let first = true; window.fetch = (url, ...more) => { if (String(url).endsWith('/v1/groups') && first) { first = false; return Promise.reject(new TypeError('made up')); } return real(url, ...more); }; }" }),

    page('who is not in the chosen group any more must choose again', async (p, s) => {
      await until(async () => (await p.choices()).includes('> Harbour Walk'), 'the group to be chosen');
      await s.remove();
      await p.click('button', TAP);
      await p.again();
      await p.shows('You’re not in the group you chose any more.');
      assert.equal((await p.find('button', /^Submit 1/)).disabled, true);
      assert.deepEqual(await p.choices(), ['> Choose', 'Personal only', 'Amber Walk']);
      await p.fits('choose again');
      await p.choose('');
      await p.click('button', /^Submit 1/);
      await p.saved(1);
      assert.deepEqual(s.ledger(), [[1, null]]);
    }, { at: (s) => `count.${s.group}` }),

    page('offline, the choice stays with the count until it is sent, once', async (p, s) => {
      await p.choose(s.group);
      await p.offline(true);
      await p.enter(6);
      await p.shows('6 for a group waiting to be saved.');
      await p.choose('');
      await p.offline(false);
      await p.saved(6);
      assert.deepEqual(s.ledger(), [[6, 'Harbour']]);
    }),

    page('a count refused for the group is kept, and can be added to the person’s own total once', async (p, s) => {
      await p.choose(s.group);
      await p.click('button', TAP, { times: 5 });
      await p.shows(/Not submitted\s+5\s/);
      await s.remove();
      await p.click('button', /^Submit 5/);
      await p.shows('5 from 31 January 2027 not counted. You’re not in that group any more, or it isn’t taking counts.');
      await p.fits('refused');
      await p.shows('You’re not in the group you chose any more.'); // so that the next one isn't refused too
      assert.deepEqual(s.ledger(), []);
      await p.click('button', 'Add 5 to my own total');
      await p.saved(5);
      await p.shows('Everything submitted is saved.');
      assert.deepEqual(s.ledger(), [[5, null]]);
    }),

    page('a count over the daily limit is kept, says why, and can go to the person’s own total', async (p, s) => {
      const { group } = await s.other.change('create', { key: crypto.randomUUID(), name: 'Open Harbour', agreed: true, public: true });
      await s.me.change('join-public', { group, agreed: true });
      for (let i = 0; i < 10; i += 1) await s.me.count(1000, group);
      await p.again();
      await p.choose(group);
      await p.click('button', TAP, { times: 5 });
      await p.click('button', /^Submit 5/);
      await p.shows('5 from 31 January 2027 not counted. It would go over the daily limit of 10,000 for that public group.');
      await p.fits('over the limit');
      await p.click('button', 'Add 5 to my own total');
      await p.shows('Everything submitted is saved.');
      assert.deepEqual(s.ledger().at(-1), [5, null]);
    }),

    page('a count for a group that waited too long says that adding it to today is for the person alone', async (p, s) => {
      await p.choose(s.group);
      await p.offline(true);
      await p.enter(8);
      await p.shows('8 for a group waiting to be saved.');
      await p.pass(25 * HOUR);
      await p.shows('8 from 31 January 2027 not counted. It waited too long to be sent. It was for a group. Added to today, it counts for you alone.');
      await p.offline(false);
      await p.click('button', 'Add 8 to today');
      await p.saved(8);
      assert.deepEqual(s.ledger(), [[8, null]]);
    }),

    page('history says for which group an entry was, and correcting it says what goes down', async (p, s) => {
      await p.shows(/5\s+saved at 10:00\s+For Harbour Walk/);
      await p.shows(/6\s+saved at 10:00\s+For a group you’ve left/);
      assert.equal((await p.text()).match(/For /g).length, 2); // the third is for the person alone
      await p.fits('a day');
      await p.click('button', /entry of 5 /);
      await p.click('textbox', 'How many to take off?');
      await p.type('2');
      await p.click('button', 'Continue');
      await p.shows('3 will be left, and your totals and the group’s go down by 2.');
      await p.click('button', 'Take 2 off');
      await p.shows('2 taken off an entry');
      assert.deepEqual(s.rows(`SELECT total_units FROM group_counters WHERE group_id = '${s.group}'`), [{ total_units: 3 }]);
      await p.click('button', /entry of 7 /);
      await p.click('textbox', 'How many to take off?');
      await p.type('1');
      await p.click('button', 'Continue');
      await p.shows('6 will be left, and your totals go down by 1.');
    }, {
      at: () => 'day/2027-01-31',
      before: async (s) => {
        await s.me.count(5, s.group);
        await s.me.count(6, s.second);
        await s.me.count(7);
        await s.me.change('leave', { group: s.second });
      },
    }),

    ...LAYOUTS.map(([name, options, script]) => page(`Count and a day ${name}: contrast, sizes and names, and nothing cut off`, async (p, s) => {
      await until(async () => (await p.choices()).includes(`> ${LONG}`), 'the group to be chosen');
      await p.shows('Goes to: W');
      await p.fits('Count');
      await s.remove();
      await p.enter(5);
      await p.shows('You’re not in that group any more');
      await p.fits('refused');
      await p.evaluate("location.hash = '#day/2027-01-31'");
      await p.shows('For a group you’ve left');
      await p.fits('a day');
    }, { ...options, script, at: (s) => `count.${s.group}`, before: async (s) => { s.sqlite.prepare('UPDATE groups SET name = ?').run(LONG); await s.me.count(5, s.group); await s.me.count(5, s.second); } })),
  ]);
});
