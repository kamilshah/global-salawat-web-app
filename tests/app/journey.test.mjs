// The whole way of three made-up people through a group, each in a browser of their own, from signing up to the end of the group (#134).
// After each step, what every person sees is compared with a calculation that knows only what they did. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findBrowser } from '../client/lib/chromium.mjs';
import { PEOPLE } from '../../src/local/made-up-google.mjs';
import { handy } from './lib/groups.mjs';
import { NOW, buildApp, chrome, deviceClock, serve, until } from './lib/page.mjs';

const COPY = "Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { globalThis.copied = text; } } });";
const DAY = 86_400_000;
const START = NOW - 9 * DAY; // all of it is in one month
const GROUP = 'Harbour Walk';
const binary = findBrowser();

test('three people, one group, from the first link to its end', { skip: binary ? false : 'no Chrome or Chromium on this machine (set CHROME_BIN)' }, async (t) => {
  const [{ dist, remove }, browser] = await Promise.all([buildApp(), chrome(binary)]);
  const s = await serve(dist, { signedIn: false });
  s.clock.now = START;
  const today = () => new Date(s.clock.now).getUTCDate(); // of January 2027
  t.after(async () => { await s.close(); await browser.close(); remove(); });

  /** The separate calculation: [{ who, units, group, day, of }], a correction as units below 0, done on a day and listed under the day of its entry, who is in the group, and whether it is still there. */
  const counted = [];
  const members = new Set();
  let there = false;
  const sum = (rows) => rows.reduce((n, r) => n + r.units, 0);
  /** What this person is told: their own counts at once, those of others from the next day on. */
  const told = (who) => counted.filter((r) => r.group && (r.who === who || r.day < today()));

  const people = [];
  async function person(i, name, address = '') {
    const p = handy(await browser.open(`${s.url}/${address}`, { before: deviceClock(s.clock.now) + COPY }));
    Object.assign(p, { who: name, go: async (link) => { await p.click('link', link); await p.find('heading', link); } });
    await p.click('link', address ? 'Sign in to join' : 'Sign in to count');
    await p.click('link', 'Sign in with Google');
    await p.click('link', PEOPLE[i].name);
    await p.write('Display name', name);
    await p.click('checkbox', /18 or over/);
    await p.click('checkbox', /I agree/);
    await p.click('button', 'Continue');
    people.push(p);
    return p;
  }

  async function agrees(step) {
    const all = sum(counted);
    assert.equal(s.sqlite.prepare('SELECT gross_added_units - corrected_units AS n FROM global_counter').get().n, all, `${step}: the shared total`);
    for (const p of people) {
      await p.evaluate("location.hash = '#history'");
      await p.again();
      const own = sum(counted.filter((r) => r.who === p.who));
      await p.shows(new RegExp(`Your lifetime total\\s+${own}\\s`));
      await p.click('link', 'Groups');
      await p.find('heading', 'Groups');
      if (!there || !members.has(p.who)) { await p.shows('You’re not in a group.'); continue; }
      const total = sum(told(p.who));
      await p.shows(new RegExp(`${GROUP}\\s+(You are an owner|Member)\\s+${total} in total`));
      await p.click('link', new RegExp(GROUP));
      await p.shows(new RegExp(`Group total\\s+${total}\\s`));
      const seen = await p.evaluate(`(() => { const of = (title) => [...document.querySelectorAll('main h2')].find((h) => h.textContent === title).parentElement; const text = (li) => li.innerText.replace(/\\s+/g, ' ').trim(); return [...of('Members').querySelectorAll('li')].map((li) => li.querySelector('bdi').textContent + ' ' + li.querySelector('strong').textContent).concat('|', [...of('Your contributions this month').querySelectorAll('li')].map(text)); })()`);
      const mine = told(p.who).filter((r) => r.who === p.who);
      const days = [...new Set(mine.map((r) => r.of))].sort((x, y) => y - x);
      assert.deepEqual(seen, [...[...members].sort().map((who) => `${who} ${sum(told(p.who).filter((r) => r.who === who))}`), '|', ...days.map((day) => `${day} January 2027 ${sum(mine.filter((r) => r.of === day))}`)], `${step}: what ${p.who} sees`);
    }
  }
  /** The same again on the next day, when what others did is told. */
  async function agreesTomorrowToo(step) {
    await agrees(step);
    s.clock.now += DAY;
    for (const p of people) await p.moveClock(DAY);
    await agrees(`${step}, the next day`);
  }
  /** Counts on the screen, for the group or alone, by typing. */
  async function count(p, units, group) {
    await p.evaluate("location.hash = '#home'");
    await p.find('heading', 'Home');
    if (group) { await p.go('Groups'); await p.click('link', new RegExp(GROUP)); await p.click('link', 'Count for this group'); await p.shows(`Goes to: ${GROUP}`); } else await p.go('Count');
    const before = counted.length;
    counted.push({ who: p.who, units, group, day: today(), of: today() });
    await p.click('textbox', 'How many?');
    await p.type(String(units));
    await p.click('button', group ? `Submit this number to ${GROUP}` : 'Submit this number');
    await until(() => s.sqlite.prepare('SELECT count(*) AS n FROM ledger WHERE units > 0').get().n === before + 1, `${p.who}'s count of ${units}`);
  }

  const amber = await person(0, 'Amber Kite');
  await amber.find('heading', 'Home');
  await count(amber, 11, false); // before there is any group
  await amber.go('Groups');
  await amber.click('link', 'Create a group');
  await amber.write('Group name', GROUP);
  await amber.click('checkbox', /what members see/);
  await amber.click('button', 'Create group');
  await amber.click('link', 'Invite people');
  await amber.click('button', 'Make an invitation link');
  await amber.click('button', 'Copy link');
  await amber.shows('Copied.');
  [there] = [true, members.add('Amber Kite')];
  const address = new URL(await amber.evaluate('globalThis.copied')).hash;

  for (const [i, name] of [[1, 'Blue Boat'], [2, 'Calm River']]) {
    const p = await person(i, name, address);
    await p.shows(`You’ve been invited to ${GROUP}.`);
    await p.click('checkbox', /what members will see/);
    await p.click('button', 'Join group');
    await p.shows(`You are in ${GROUP} now.`);
    members.add(name);
  }
  const [, blue, calm] = people;
  await agrees('all have joined');

  await count(amber, 5, true);
  await count(blue, 70, true);
  await count(calm, 9, true);
  await count(blue, 30, false);
  await agreesTomorrowToo('all have counted');

  await blue.go('History');
  await blue.click('link', new RegExp(`${today() - 1} January 2027`));
  await blue.click('button', /entry of 70 /);
  await blue.click('textbox', 'How many to take off?');
  await blue.type('8');
  await blue.click('button', 'Continue');
  await blue.click('button', 'Take 8 off');
  await blue.shows('8 taken off an entry');
  counted.push({ who: 'Blue Boat', units: -8, group: true, day: today(), of: today() - 1 });
  await agreesTomorrowToo('one has corrected');

  await calm.click('button', 'Leave group');
  await calm.click('button', 'Leave');
  await calm.shows(`You have left ${GROUP}.`);
  members.delete('Calm River');
  await agreesTomorrowToo('one has left');

  await amber.click('link', 'Manage group');
  await amber.click('button', 'Options for Blue Boat');
  await amber.click('button', 'Remove from the group');
  await amber.click('button', 'Remove');
  await amber.shows('Blue Boat is not in the group any more.');
  members.delete('Blue Boat');
  await agreesTomorrowToo('one was removed');

  await amber.click('link', 'Manage group');
  await amber.click('checkbox', /can’t be undone/);
  await amber.click('button', 'Delete group');
  await amber.shows(`${GROUP} is deleted.`);
  there = false;
  await agrees('the group is deleted');
  assert.deepEqual(people.map((p) => sum(counted.filter((r) => r.who === p.who))), [16, 92, 9]); // the calculation itself, by hand
  const token = address.slice('#join.'.length);
  assert.ok(!people.some((p) => p.asked.some((url) => url.includes(token))));
  assert.deepEqual(people.flatMap((p) => p.said).filter((line) => !line.startsWith('Failed to load resource')), []);
});
