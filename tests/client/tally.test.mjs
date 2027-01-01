// Counting without an account on the phone (#202, ADR-003): what waits, today's number, the running total and undo. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { NotSavedError } from '../../src/client/errors.mjs';
import { createTally } from '../../src/client/tally.mjs';
import { HOUR, MINUTE, NOW, dateIn, memoryStore } from './lib/device.mjs';

/** Test placeholders only. */
const SETTINGS = { MAX_UNITS: 50, RETRY_FOR: 10 * HOUR, FIRST_WAIT: 1000, LONGEST_WAIT: 60_000 };
const WORDS = 'made-up-1';
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const refusal = (status, code) => json(status, { code, retryable: true, message: 'x' });

/** A phone and a server that keeps each code. meet(path, body): an answer or a fault in place of the server's. lose: the server has it, and no answer comes. */
function phone({ store = memoryStore(), agreed = true } = {}) {
  if (agreed) store.records.set('device', [{ adult: true, agreed: WORDS, total: 0, day: { date: '', units: 0 }, queue: [], saved: [] }]);
  const d = { store, clock: NOW, zone: 'UTC', sent: [], server: new Map(), meet: null, lose: false, online: true };
  let n = 0;
  const serve = (path, { code, units }) => {
    const known = d.server.get(code);
    if (path === 'undo') { if (!known) return refusal(410, 'UNDO_ENDED'); known.undone = true; return json(200, known); }
    if (!known) d.server.set(code, { units, undone: false });
    return json(known ? 200 : 201, d.server.get(code));
  };
  const send = (path) => async (body) => {
    d.sent.push([path, structuredClone(body)]);
    const instead = await d.meet?.(path, body);
    if (instead) return instead;
    const answer = serve(path, body);
    if (d.lose) throw new Error('no answer');
    return answer;
  };
  d.open = (more = {}) => createTally({
    store, clock: () => d.clock, dateOf: (at) => dateIn(d.zone)(at), settings: SETTINGS, words: WORDS, add: send('add'), undo: send('undo'), online: () => d.online,
    newId: () => `abcdef00-0000-4000-9000-${String(n += 1).padStart(12, '0')}`, ...more,
  });
  d.units = () => [...d.server.values()].reduce((sum, a) => sum + (a.undone ? 0 : a.units), 0);
  return d;
}
const numbers = ({ today, total, notSubmitted, waiting, checking, needsAttention }) => [today, total, notSubmitted, waiting, checking, needsAttention];
const typed = async (t, units) => { await t.form().add(units); return t.sync(); };

test('taps wait until they are submitted; once the server has them they are in today and in the running total, and nothing else of them is kept but what undo needs', async () => {
  const d = phone();
  const t = d.open();
  for (let n = 0; n < 4; n += 1) await t.tap();
  await t.takeOff();
  assert.deepEqual(numbers(await t.view()), [0, 0, 3, 0, 0, 0]);
  await t.sync();
  assert.deepEqual(d.sent, []);
  await t.submit();
  assert.deepEqual(numbers((await t.sync()).view), [3, 3, 0, 0, 0, 0]);
  assert.deepEqual(d.sent, [['add', { code: 'abcdef00-0000-4000-9000-000000000001', units: 3, tried_for: 0 }]]);
  assert.deepEqual([...d.store.records.values()], [[{ adult: true, agreed: WORDS, total: 3, day: { date: '2027-01-31', units: 3 }, queue: [], saved: [{ code: 'abcdef00-0000-4000-9000-000000000001', units: 3, date: '2027-01-31', at: NOW, undos: 0 }] }]]);
});

test('an answer that is lost: it is sent again with the same code and the minutes since the first try, and counted once', async () => {
  const d = phone();
  d.lose = true;
  assert.deepEqual([(await typed(d.open(), 7)).stopped, d.units()], ['later', 7]);
  d.lose = false;
  d.clock += 90 * MINUTE + 59_000;
  const { view } = await d.open().sync(); // the app was closed in between
  assert.deepEqual([numbers(view), d.units()], [[7, 7, 0, 0, 0, 0], 7]);
  assert.deepEqual(d.sent.map(([, b]) => [b.code, b.tried_for]), [['abcdef00-0000-4000-9000-000000000001', 0], ['abcdef00-0000-4000-9000-000000000001', 90]]);
});

test('the first try is noted before anything is sent, so that a phone that stops in the middle still knows of it', async () => {
  const d = phone();
  let noted;
  d.meet = async () => { noted = structuredClone([...d.store.records.values()][0][0].queue[0].triedAt); };
  await typed(d.open(), 7);
  assert.equal(noted, NOW);
});

test('a number that was clearly refused for now is surely not counted: it can wait for any time and goes as if for the first time', async () => {
  for (const [status, code, stopped] of [[429, 'DAY_FULL', 'full'], [429, 'TOO_MANY', 'later'], [401, 'LOCKED', 'locked'], [503, 'CLOSED', 'later'], [404, 'NOT_FOUND', 'later']]) {
    const d = phone();
    d.meet = () => refusal(status, code);
    for (let n = 0; n < 3; n += 1) { assert.equal((n ? await d.open().sync() : await typed(d.open(), 7)).stopped, stopped, code); d.clock += 9 * HOUR; }
    d.meet = null;
    const { view } = await d.open().sync();
    assert.deepEqual([view.total, d.sent.map(([, b]) => b.tried_for)], [7, [0, 0, 0, 0]], code);
  }
});

test('once a try got no answer, or one that isn’t clear, a clear refusal later doesn’t take the first try away', async () => {
  const unclear = [() => { throw new Error('no answer'); }, () => refusal(503, 'STORAGE_TRANSIENT'), () => refusal(500, 'INTERNAL'), () => new Response('<p>Wi-Fi', { status: 200 }), () => new Response('<p>x', { status: 429 }), () => json(201, { units: 6, undone: false }), () => json(200, {})];
  for (const [i, meet] of unclear.entries()) {
    const d = phone();
    d.meet = meet;
    assert.equal((await typed(d.open(), 7)).stopped, 'later', `${i}`);
    assert.equal((await d.open().view()).waiting, 7);
    d.meet = () => refusal(429, 'DAY_FULL');
    d.clock += HOUR;
    await d.open().sync();
    d.clock += HOUR;
    await d.open().sync();
    assert.deepEqual(d.sent.map(([, b]) => b.tried_for), [0, 60, 120], `${i}`);
  }
});

test('too old to be sent again: it may have been counted, so it is never sent again, and the person decides', async () => {
  for (const [act, total] of [['remove', 0], ['keep', 7]]) {
    const d = phone();
    d.lose = true;
    await typed(d.open(), 7);
    d.clock += 11 * HOUR;
    assert.deepEqual(numbers(await d.open().view()), [0, 0, 0, 0, 7, 0]);
    d.lose = false;
    d.meet = () => refusal(422, 'OP_TOO_OLD');
    const { view, stopped } = await d.open().sync();
    assert.deepEqual([stopped, numbers(view), view.items[0].state], [null, [0, 0, 0, 0, 0, 7], 'unknown']);
    await d.open().sync();
    assert.equal(d.sent.length, 2);
    const after = await d.open()[act](view.items[0].code);
    assert.deepEqual([after.total, after.today, after.items.length, d.sent.length], [total, total, 0, 2]);
  }
});

test('a refusal for good: not counted if it was the first try, and perhaps counted if an earlier one got no answer', async () => {
  for (const [lose, status, code, state] of [[false, 400, 'VALIDATION_FAILED', 'refused'], [true, 400, 'VALIDATION_FAILED', 'unknown'], [false, 409, 'OP_CONFLICT', 'unknown']]) {
    const d = phone();
    d.lose = lose;
    if (lose) await typed(d.open(), 7);
    d.lose = false;
    d.meet = () => refusal(status, code);
    const { view } = lose ? await d.open().sync() : await typed(d.open(), 7);
    assert.equal(view.items[0].state, state);
    const kept = await d.open().keep(view.items[0].code);
    assert.equal(kept.total, state === 'unknown' ? 7 : 0);
  }
});

test('only what needs the person’s attention can be removed or kept', async () => {
  const d = phone();
  const t = d.open();
  await t.tap();
  await t.form().add(7);
  for (const { code } of (await t.view()).items) { await t.remove(code); await t.keep(code); }
  assert.deepEqual(numbers(await t.view()), [0, 0, 1, 7, 0, 0]);
});

test('today is the day on which it was entered: what is saved after midnight goes only to the running total, and today starts at 0', async () => {
  const d = phone();
  await typed(d.open(), 5);
  d.online = false;
  d.clock = Date.parse('2027-01-31T23:59:00Z');
  const t = d.open();
  await t.tap();
  assert.equal((await typed(t, 7)).stopped, 'offline');
  d.clock += 2 * MINUTE;
  await t.tap();
  await t.submit();
  d.online = true;
  const { view } = await t.sync();
  assert.deepEqual([view.today, view.total, d.sent.map(([, b]) => b.units)], [1, 14, [5, 1, 7, 1]]);
});

test('undo takes a saved number off both numbers, once, also from another tab at the same moment', async () => {
  const d = phone();
  await typed(d.open(), 5);
  await typed(d.open(), 7);
  const [{ code }] = (await d.open().view()).saved;
  const all = await Promise.all([d.open().undo(code), d.open().undo(code)]);
  assert.deepEqual(all.map((a) => a.outcome), ['undone', 'undone']);
  const view = await d.open().view();
  assert.deepEqual([view.today, view.total, view.saved.map((s) => s.units), d.units()], [5, 5, [5], 5]);
  assert.deepEqual((await d.open().undo(code)).outcome, 'gone');
});

test('undo after midnight leaves today alone, and no number goes below 0', async () => {
  const d = phone();
  await typed(d.open(), 7);
  d.clock = Date.parse('2027-01-31T23:59:00Z');
  await typed(d.open(), 9);
  d.clock += 2 * MINUTE;
  await typed(d.open(), 2);
  const t = d.open();
  const [two, nine] = (await t.view()).saved;
  assert.deepEqual([two.units, nine.units], [2, 9]);
  let { view } = await t.undo(nine.code);
  assert.deepEqual([view.today, view.total], [2, 9]);
  await t.setTotal(1);
  ({ view } = await t.undo(two.code));
  assert.deepEqual([view.today, view.total], [0, 0]);
});

test('an undo without an answer is sent again by the person; if the code has gone by then nobody can tell, and the numbers stay', async () => {
  const d = phone();
  await typed(d.open(), 7);
  const t = d.open();
  const [{ code }] = (await t.view()).saved;
  d.lose = true;
  let told = await t.undo(code);
  assert.deepEqual([told.outcome, told.view.total, told.view.saved[0].unheard, d.units()], ['unheard', 7, true, 0]);
  d.lose = false;
  assert.deepEqual([(await t.undo(code)).outcome, (await t.view()).total], ['undone', 0]);

  for (const [lose, expected] of [[true, 'unsure'], [false, 'ended']]) {
    const e = phone();
    await typed(e.open(), 7);
    const [saved] = (await e.open().view()).saved;
    e.lose = lose;
    if (lose) await e.open().undo(saved.code);
    e.lose = false;
    e.server.clear();
    told = await e.open().undo(saved.code);
    assert.deepEqual([told.outcome, told.view.total, told.view.today, told.view.saved], [expected, 7, 7, []]);
  }
});

test('an undo that was clearly refused for now did nothing, so it is not in doubt later', async () => {
  const d = phone();
  await typed(d.open(), 7);
  const [{ code }] = (await d.open().view()).saved;
  for (const [status, name] of [[429, 'TOO_MANY'], [401, 'LOCKED'], [503, 'CLOSED']]) {
    d.meet = () => refusal(status, name);
    const told = await d.open().undo(code);
    assert.deepEqual([told.outcome, told.view.saved[0].unheard], ['later', false], name);
  }
  d.meet = () => { throw new Error('no answer'); };
  await d.open().undo(code);
  d.meet = () => refusal(429, 'TOO_MANY');
  assert.deepEqual([(await d.open().undo(code)).outcome, (await d.open().view()).saved[0].unheard], ['unheard', true]);
});

test('undo is offered as long as a retry would be taken, and the code then leaves the phone, unless an undo is in doubt', async () => {
  const d = phone();
  await typed(d.open(), 7);
  d.clock += SETTINGS.RETRY_FOR;
  assert.equal((await d.open().view()).saved.length, 1);
  d.clock += 1;
  assert.deepEqual([(await d.open().view()).saved, [...d.store.records.values()][0][0].saved], [[], []]);
  await typed(d.open(), 8);
  d.lose = true;
  await d.open().undo((await d.open().view()).saved[0].code);
  d.clock += SETTINGS.RETRY_FOR + 1;
  assert.equal((await d.open().view()).saved.length, 1);
});

test('a number already undone, such as a late answer tells, is not added to this phone', async () => {
  const d = phone();
  d.meet = (_, body) => json(200, { units: body.units, undone: true });
  const { view } = await typed(d.open(), 7);
  assert.deepEqual([numbers(view), view.saved], [[0, 0, 0, 0, 0, 0], []]);
});

test('an old total can be typed in: only this phone knows of it, and only a whole number is taken', async () => {
  const d = phone();
  const t = d.open();
  await typed(t, 7);
  for (const wrong of ['', 'x', '-1', '1.5', '1e3', '1000000000000', null]) await assert.rejects(t.setTotal(wrong), RangeError, `${wrong}`);
  const view = await t.setTotal(' 1200 ');
  assert.deepEqual([view.total, view.today, d.sent.length], [1200, 7, 1]);
  assert.equal((await typed(t, 3)).view.total, 1203);
  assert.equal((await t.setTotal('0')).total, 0);
});

test('without the 18+ confirmation and agreeing to the words of now nothing is sent; both are kept on the phone only, and go when it is cleared', async () => {
  const d = phone({ agreed: false });
  const t = d.open();
  assert.equal((await t.view()).ready, false);
  assert.deepEqual([(await typed(t, 7)).stopped, d.sent], ['agree', []]);
  assert.equal((await t.agree()).ready, true);
  assert.equal((await t.sync()).view.total, 7);
  assert.ok(!/adult|agree|made-up/.test(JSON.stringify(d.sent)));
  const other = d.open({ words: 'made-up-2' }); // the words have changed since
  assert.equal((await other.view()).ready, false);
  assert.equal((await typed(other, 1)).stopped, 'agree');
  const [{ code }] = (await other.view()).saved;
  assert.equal((await other.undo(code)).outcome, 'undone'); // taking back needs no agreeing
  await t.clear();
  assert.equal(d.store.records.size, 0);
  assert.deepEqual([numbers(await t.view()), (await t.view()).ready], [[0, 0, 0, 0, 0, 0], false]);
});

test('two tabs send the same number: one is refused for now, the other gets no answer, in either order. The first try stays noted', async () => {
  for (const lostFirst of [true, false]) {
    const d = phone();
    await d.open().form().add(7);
    const answers = [];
    d.meet = () => new Promise((resolve, reject) => { answers.push({ refuse: () => resolve(refusal(429, 'DAY_FULL')), lose: () => reject(new Error('no answer')) }); });
    const both = [d.open().sync(), d.open().sync()];
    while (answers.length < 2) await new Promise((resolve) => { setImmediate(resolve); });
    const [one, two] = lostFirst ? ['lose', 'refuse'] : ['refuse', 'lose'];
    answers[0][one]();
    await new Promise((resolve) => { setImmediate(resolve); });
    answers[1][two]();
    await Promise.all(both);
    d.meet = null;
    d.clock += HOUR;
    await d.open().sync();
    assert.equal(d.sent.at(-1)[1].tried_for, 60, `${lostFirst}`);
  }
});

test('one form is one number, however often it is sent; a number over the cap is never stored', async () => {
  const d = phone();
  const t = d.open();
  for (const wrong of ['0', '51', 'x', '', '1.5', '-3']) await assert.rejects(t.form().add(wrong), RangeError, wrong);
  const form = t.form();
  await Promise.all([form.add('50'), form.add('50'), form.add(' 50 ')]);
  await assert.rejects(form.add('49'), /another number/);
  for (let n = 0; n < 60; n += 1) await t.tap();
  await t.submit();
  await t.sync();
  assert.deepEqual(d.sent.map(([, b]) => b.units), [50, 50, 10]);
});

test('two tabs send the same number at the same time, and it is in the totals once', async () => {
  const d = phone();
  await d.open().form().add(7);
  const [a, b] = [d.open(), d.open()];
  await Promise.all([a.sync(), b.sync()]);
  assert.deepEqual([(await a.view()).total, d.units()], [7, 7]);
});

test('cleared while one is on its way: its answer adds nothing', async () => {
  const d = phone();
  const t = d.open();
  d.meet = async () => { await d.open().clear(); };
  await typed(t, 7);
  assert.deepEqual(numbers(await t.view()), [0, 0, 0, 0, 0, 0]);
});

test('what is added while sending goes along, waits grow up to a limit, and the server’s own wait counts', async () => {
  const d = phone();
  const t = d.open();
  let more = true;
  d.meet = async () => { if (more) { more = false; await t.form().add(2); t.sync(); } };
  assert.equal((await typed(t, 1)).view.total, 3);
  d.meet = () => refusal(503, 'STORAGE_TRANSIENT');
  const waits = [(await typed(t, 1)).wait];
  for (let n = 0; n < 7; n += 1) waits.push((await t.sync()).wait);
  assert.deepEqual(waits, [1000, 2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000]);
  d.meet = () => json(429, { code: 'TOO_MANY' }, { 'retry-after': '90' });
  assert.equal((await t.sync()).wait, 90_000);
});

test('one number that always meets a fault doesn’t hold up the others', async () => {
  const d = phone();
  d.meet = (_, { units }) => (units === 1 ? refusal(500, 'INTERNAL') : null);
  const t = d.open();
  await t.form().add(1);
  await t.form().add(2);
  const { stopped, view } = await t.sync();
  assert.deepEqual([stopped, view.total, view.waiting], ['later', 2, 1]);
});

test('a phone that can’t store says so, and nothing is sent that is not noted', async () => {
  const d = phone();
  const t = d.open();
  await t.form().add(7);
  d.store.broken = true;
  for (const work of [() => t.tap(), () => t.sync(), () => t.setTotal('5'), () => t.undo('x')]) await assert.rejects(work(), NotSavedError);
  assert.deepEqual(d.sent, []);
});

test('random days of counting, lost answers, undo and stopped tabs: this phone and the server never disagree on what was saved', async () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    let x = seed * 7919;
    const dice = (n) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); };
    const d = phone();
    d.meet = () => { const n = dice(5); if (n === 0) return refusal(429, 'DAY_FULL'); if (n === 1) throw new Error('offline'); d.lose = n === 2; return null; };
    for (let step = 0; step < 60; step += 1) {
      const t = d.open();
      const pick = dice(5);
      if (pick === 0) await t.tap();
      else if (pick === 1) await t.submit();
      else if (pick === 2) await t.form().add(1 + dice(50));
      else if (pick === 3) { const { saved } = await t.view(); if (saved.length) await t.undo(saved[dice(saved.length)].code); } else await Promise.all([t.sync(), d.open().sync()]);
      d.clock += dice(10) * MINUTE; // ten hours never pass, so that nothing is left in doubt
    }
    d.meet = null;
    d.lose = false;
    const t = d.open();
    await t.sync();
    for (const s of (await t.view()).saved.filter((one) => one.unheard)) await t.undo(s.code);
    assert.equal((await t.view()).total, d.units(), `seed ${seed}`);
  }
});

test('it does not start without each value', () => {
  assert.throws(() => phone().open({ words: undefined }), /words/);
  for (const name of Object.keys(SETTINGS)) for (const bad of [undefined, '[TBD]', 0, 1.5]) assert.throws(() => phone().open({ settings: { ...SETTINGS, [name]: bad } }), new RegExp(name));
  assert.throws(() => phone().open({ settings: { ...SETTINGS, OTHER: 1 } }), /unknown setting: OTHER/);
});
