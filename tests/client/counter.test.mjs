// Counting on the device (#101). In memory, not a browser. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCounter } from '../../src/client/counter.mjs';
import { NotSavedError } from '../../src/client/errors.mjs';
import { HOUR, MINUTE, NOW, SETTINGS, device } from './lib/device.mjs';

const tap = async (app, times) => { for (let i = 0; i < times; i += 1) await app.tap(); };
const brief = (items) => items.map((i) => [i.state, i.units, i.source, i.localDate]);

async function changesNothing(d, act) {
  const before = structuredClone([...d.store.records]);
  const result = await act();
  assert.deepEqual([...d.store.records], before);
  return result;
}

test('taps add to one count that stays on the device until Submit, also when the app closes', async () => {
  const d = device();
  const view = await d.open().tap();
  assert.deepEqual([view.notSubmitted, view.waiting, view.needsAttention], [1, 0, 0]);
  d.clock += MINUTE;
  await tap(d.open(), 2);
  assert.deepEqual(d.held(), [{ opId: d.held()[0].opId, units: 3, source: 'TAP', claimedAt: NOW, localDate: '2027-01-31', state: 'open', reason: null, groupId: null }]);
  const submitted = await d.open().submit();
  assert.deepEqual([submitted.notSubmitted, submitted.waiting], [0, 3]);
  assert.deepEqual(brief(d.held()), [['waiting', 3, 'TAP', '2027-01-31']]);
  assert.equal(d.held()[0].claimedAt, NOW);
});

test('Submit twice makes nothing new, and taps after it are a new count', async () => {
  const d = device();
  const app = d.open();
  await tap(app, 2);
  await Promise.all([app.submit(), app.submit()]);
  await app.tap();
  assert.deepEqual(brief(d.held()), [['waiting', 2, 'TAP', '2027-01-31'], ['open', 1, 'TAP', '2027-01-31']]);
  assert.notEqual(d.held()[0].opId, d.held()[1].opId);
  const app2 = device().open();
  assert.equal((await app2.submit()).waiting, 0);
});

test('one can be taken off at a time, from the latest count, and never below nothing', async () => {
  const d = device({ settings: { MAX_UNITS_PER_OP: 2 } });
  const app = d.open();
  await tap(app, 3);
  assert.equal((await app.takeOff()).notSubmitted, 2);
  assert.deepEqual(brief(d.held()), [['open', 2, 'TAP', '2027-01-31']]);
  await app.takeOff();
  assert.equal((await app.takeOff()).notSubmitted, 0);
  assert.equal((await app.takeOff()).notSubmitted, 0);
  assert.deepEqual(d.held(), []);
  await app.tap();
  await app.submit();
  assert.equal((await changesNothing(d, () => app.takeOff())).waiting, 1);
});

test('a tap on another date, or above the maximum, starts another count', async () => {
  const d = device({ zone: 'Etc/GMT-14', settings: { MAX_UNITS_PER_OP: 3 } });
  const app = d.open();
  d.clock = NOW - 1; // the last moment of 31 January there
  await tap(app, 4);
  d.clock = NOW;
  await app.tap();
  assert.deepEqual(brief(d.held()), [['open', 3, 'TAP', '2027-01-31'], ['open', 1, 'TAP', '2027-01-31'], ['open', 1, 'TAP', '2027-02-01']]);
  d.zone = 'UTC'; // the account moves to another zone, where it is still 31 January
  await app.tap();
  assert.equal(d.held()[1].units, 2);
  assert.equal((await app.submit()).waiting, 6);
  assert.deepEqual(d.held().map((i) => i.claimedAt), [NOW - 1, NOW - 1, NOW]);
});

test('a typed number is its own entry at once and leaves the tapped count alone', async () => {
  const d = device();
  const app = d.open();
  await tap(app, 2);
  const view = await app.form().add('33');
  assert.deepEqual([view.notSubmitted, view.waiting], [2, 33]);
  assert.deepEqual(brief(d.held()), [['open', 2, 'TAP', '2027-01-31'], ['waiting', 33, 'MANUAL', '2027-01-31']]);
});

test('the same form sent twice makes one entry, also after a failed try', async () => {
  const d = device();
  const app = d.open();
  const form = app.form();
  await Promise.all([form.add('5'), form.add('5')]);
  await form.add('5');
  await app.form().add('5');
  assert.equal(d.held().length, 2);
  const second = app.form();
  d.store.broken = true;
  await assert.rejects(second.add('6'), NotSavedError);
  d.store.broken = false;
  await second.add('6');
  assert.deepEqual([d.held().length, d.held()[2].units], [3, 6]);
});

test('a form stores the number last typed, and once stored it takes no other', async () => {
  const d = device();
  const app = d.open();
  const form = app.form();
  d.store.broken = true;
  await assert.rejects(form.add('6'), NotSavedError);
  d.store.broken = false;
  await form.add('7');
  assert.deepEqual(brief(d.held()), [['waiting', 7, 'MANUAL', '2027-01-31']]);
  await assert.rejects(changesNothing(d, () => form.add('6')), /already/);
  const quick = app.form();
  const [one, two] = await Promise.allSettled([quick.add('8'), quick.add('9')]);
  assert.deepEqual([one.status, two.status, d.held().map((i) => i.units)], ['fulfilled', 'rejected', [7, 8]]);
});

test('a form that was stored adds nothing when sent again, even after its entry has gone', async () => {
  const d = device();
  const app = d.open();
  const form = app.form();
  await form.add('5');
  d.clock += 24 * HOUR;
  await app.view();
  await app.addAgain(d.held()[0].opId);
  await changesNothing(d, () => form.add('5'));
  await app.clear();
  await changesNothing(d, () => form.add('5'));
  assert.deepEqual(d.held(), []);
});

test('a number that is not whole, or outside 1 to the maximum, is refused and nothing is stored', async () => {
  const d = device();
  const form = d.open().form();
  for (const value of ['', ' ', '0', '-1', '1.5', '1e1', 'x', '51', '0x1', '٣', null, undefined, 1.5, NaN, '9'.repeat(400)]) await assert.rejects(form.add(value), RangeError, String(value));
  assert.deepEqual(d.held(), []);
  await form.add(' 050 ');
  assert.equal(d.held()[0].units, 50);
});

test('the age of the oldest count not submitted is given, with a reminder', async () => {
  const d = device();
  const app = d.open();
  assert.deepEqual([(await app.view()).oldest, (await app.view()).remind], [null, false]);
  await app.tap();
  d.clock += SETTINGS.REMIND_AFTER - 1;
  await app.form().add('3');
  d.zone = 'Etc/GMT-14'; // another date, so another count
  await app.tap();
  assert.equal(d.held().length, 3);
  assert.deepEqual([(await app.view()).oldest, (await app.view()).remind], [SETTINGS.REMIND_AFTER - 1, false]);
  d.clock += 1;
  assert.equal((await app.view()).remind, true);
  await app.submit();
  assert.deepEqual([(await app.view()).oldest, (await app.view()).remind], [null, false]);
});

test('a count or a waiting entry that is too old expires for good, even if the clock is put right', async () => {
  const d = device();
  const app = d.open();
  await app.tap();
  await app.form().add('4');
  d.clock += SETTINGS.MAX_OP_AGE;
  assert.deepEqual([(await app.view()).notSubmitted, (await app.view()).waiting], [1, 4]);
  d.clock += 1;
  const view = await app.view();
  assert.deepEqual([view.notSubmitted, view.waiting, view.needsAttention], [0, 0, 5]);
  assert.deepEqual(view.items.map((i) => [i.state, i.canAddAgain, i.canRemove]), [['expired', true, true], ['expired', true, true]]);
  d.clock = NOW;
  await app.submit();
  await app.tap();
  assert.deepEqual(brief(d.held()), [['expired', 1, 'TAP', '2027-01-31'], ['expired', 4, 'MANUAL', '2027-01-31'], ['open', 1, 'TAP', '2027-01-31']]);
});

test('adding an expired count again replaces it, once, with a new entry dated today', async () => {
  const d = device();
  const app = d.open();
  await tap(app, 3);
  d.clock += 24 * HOUR;
  const [{ opId }] = (await app.view()).items;
  await Promise.all([app.addAgain(opId), app.addAgain(opId)]);
  await app.addAgain(opId);
  assert.deepEqual(brief(d.held()), [['waiting', 3, 'MANUAL', '2027-02-01']]);
  assert.deepEqual([d.held()[0].claimedAt, d.held()[0].opId === opId], [d.clock, false]);
});

test('only an entry that needs attention can be removed or added again', async () => {
  const d = device();
  const app = d.open();
  await app.tap();
  await app.form().add('4');
  for (const { opId } of d.held()) {
    await changesNothing(d, () => app.remove(opId));
    await changesNothing(d, () => app.addAgain(opId));
  }
  d.clock += 24 * HOUR;
  const [first] = (await app.view()).items;
  assert.equal((await app.remove(first.opId)).needsAttention, 4);
  assert.deepEqual(brief(d.held()), [['expired', 4, 'MANUAL', '2027-01-31']]);
});

test('each account sees and changes only its own, and clearing is for one account', async () => {
  const d = device();
  await tap(d.open('ref-1'), 3);
  const other = d.open('ref-2');
  assert.equal((await other.view()).notSubmitted, 0);
  await other.tap();
  await other.submit();
  await other.takeOff();
  const { opId } = d.held('ref-1')[0];
  d.clock += 24 * HOUR;
  await other.remove(opId);
  await other.addAgain(opId);
  assert.equal((await other.clear()).items.length, 0);
  assert.deepEqual([...d.store.records.keys()], ['ref-1']);
  assert.deepEqual(brief(d.held('ref-1')), [['open', 3, 'TAP', '2027-01-31']]);
});

test('when the device cannot store, nothing is reported as counted', async () => {
  const d = device();
  const app = d.open();
  await app.tap();
  d.store.broken = true;
  for (const act of [() => app.tap(), () => app.takeOff(), () => app.submit(), () => app.form().add('3'), () => app.view()]) await assert.rejects(act(), NotSavedError);
  d.store.broken = false;
  assert.equal((await app.view()).notSubmitted, 1);
});

test('the group chosen at Submit applies to all of it, and stays with it', async () => {
  const d = device({ settings: { MAX_UNITS_PER_OP: 2 } });
  const app = d.open();
  await tap(app, 3);
  assert.deepEqual(d.held().map((i) => i.groupId), [null, null]);
  await app.submit('g-1');
  await tap(app, 1);
  await app.submit('g-2');
  await tap(app, 1);
  await app.submit();
  assert.deepEqual(d.held().map((i) => [i.units, i.groupId]), [[2, 'g-1'], [1, 'g-1'], [1, 'g-2'], [1, null]]);
  await app.submit('g-3');
  assert.deepEqual(d.held().map((i) => i.groupId), ['g-1', 'g-1', 'g-2', null]);
});

test('a typed number has the group of its form, and the same form never makes a second one for another group', async () => {
  const d = device();
  const form = d.open().form();
  await form.add('5', 'g-1');
  await form.add('5', 'g-1');
  await assert.rejects(changesNothing(d, () => form.add('5', 'g-2')), /already/);
  await assert.rejects(changesNothing(d, () => form.add('5')), /already/);
  assert.deepEqual(d.held().map((i) => [i.units, i.groupId]), [[5, 'g-1']]);
});

test('only the named fields are stored', async () => {
  const d = device();
  await d.open().tap();
  await d.open().form().add('3');
  for (const item of d.held()) assert.deepEqual(Object.keys(item).sort(), ['claimedAt', 'groupId', 'localDate', 'opId', 'reason', 'source', 'state', 'units']);
});

test('it does not start without approved settings and an account', () => {
  const { store } = device();
  const start = (change) => () => createCounter({ store, account: 'ref-1', clock: () => NOW, dateOf: () => '2027-01-31', settings: { ...SETTINGS, ...change.settings }, ...change.rest });
  assert.doesNotThrow(start({}));
  for (const name of Object.keys(SETTINGS)) {
    assert.throws(start({ settings: { [name]: undefined } }), new RegExp(`${name} is \\[TBD\\]`));
    for (const value of [0, 1.5, '5', NaN]) assert.throws(start({ settings: { [name]: value } }), new RegExp(name));
  }
  assert.throws(start({ settings: { OTHER: 1 } }), /unknown setting/);
  assert.throws(start({ settings: { REMIND_AFTER: SETTINGS.MAX_OP_AGE } }), /REMIND_AFTER/);
  for (const account of [undefined, '', null]) assert.throws(start({ rest: { account } }), /account/);
});
