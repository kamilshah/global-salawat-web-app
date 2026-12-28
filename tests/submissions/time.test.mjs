// Vectors E1 to E8 are the worked examples in ADR-002. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { attribute } from '../../src/submissions/time.mjs';
import { TEST_VALUES as CONFIG } from './lib/config.mjs';

const at = (text) => Date.parse(text);
const MINUTE = 60_000;

/** Attribution at server time `now` of an op the client says is `age` milliseconds old. */
function run({ now, age = 0, zone = 'UTC', history = [], isOpen, shift = 0 }) {
  const sentAt = now + shift;
  return attribute({ claimedAt: sentAt - age, sentAt, now, creationZone: zone, history, config: CONFIG, isOpen });
}
const day = (options) => run(options).attributedLocalDate;

test('E1: at UTC+14 the month turns at 10:00 UTC', () => {
  assert.equal(day({ now: at('2027-01-31T09:59:59.999Z'), zone: 'Etc/GMT-14' }), '2027-01-31');
  assert.deepEqual(run({ now: at('2027-01-31T10:00Z'), zone: 'Etc/GMT-14' }), {
    acceptedAt: at('2027-01-31T10:00Z'), effectiveAt: at('2027-01-31T10:00Z'), occurredLocalDate: '2027-02-01',
    attributedLocalDate: '2027-02-01', attributedMonth: '2027-02', lateAttribution: false,
  });
});

test('E2: at UTC-12 a tap late on 31 January, sent 31 minutes later, belongs to January', () => {
  assert.deepEqual(run({ now: at('2027-02-01T12:30Z'), age: 31 * MINUTE, zone: 'Etc/GMT+12' }), {
    acceptedAt: at('2027-02-01T12:30Z'), effectiveAt: at('2027-02-01T11:59Z'), occurredLocalDate: '2027-01-31',
    attributedLocalDate: '2027-01-31', attributedMonth: '2027-01', lateAttribution: false,
  });
});

test('E3, arithmetic only with a stubbed closed month: the op moves to the local day it was accepted', () => {
  const asked = [];
  const isOpen = (month) => { asked.push(month); return month !== '2027-01'; };
  assert.deepEqual(run({ now: at('2027-02-01T19:00Z'), age: 421 * MINUTE, zone: 'Etc/GMT+12', isOpen }), {
    acceptedAt: at('2027-02-01T19:00Z'), effectiveAt: at('2027-02-01T11:59Z'), occurredLocalDate: '2027-01-31',
    attributedLocalDate: '2027-02-01', attributedMonth: '2027-02', lateAttribution: true,
  });
  assert.deepEqual(asked, ['2027-01']);
});

test('E5: both sides of the clock change in New York are the same day', () => {
  for (const time of ['06:59', '07:00']) assert.equal(day({ now: at(`2027-03-14T${time}Z`), zone: 'America/New_York' }), '2027-03-14');
  assert.equal(day({ now: at('2027-03-14T04:59Z'), zone: 'America/New_York' }), '2027-03-13');
  assert.equal(day({ now: at('2027-03-15T03:59Z'), zone: 'America/New_York' }), '2027-03-14');
  assert.equal(day({ now: at('2027-03-15T04:00Z'), zone: 'America/New_York' }), '2027-03-15');
});

test('E6: an op uses the zone in effect when it was made, not the newest one', () => {
  const change = at('2027-01-20T10:00Z');
  const history = [{ zone: 'Etc/GMT+12', effectiveFrom: change }];
  const now = at('2027-01-20T11:00Z');
  assert.equal(day({ now, age: 90 * MINUTE, history }), '2027-01-20');
  assert.equal(day({ now, age: 30 * MINUTE, history }), '2027-01-19');
  assert.equal(day({ now, age: now - change, history }), '2027-01-19');
  assert.equal(day({ now, age: now - change + 1, history }), '2027-01-20');
});

test('several zone changes, in any order; the late rule uses the zone at the accepted time', () => {
  const history = [
    { zone: 'Etc/GMT-14', effectiveFrom: at('2027-01-20T10:00Z') }, { zone: 'UTC', effectiveFrom: at('2027-01-01T00:00Z') }, { zone: 'Etc/GMT+12', effectiveFrom: at('2027-01-20T09:00Z') },
  ];
  const now = at('2027-01-20T10:30Z');
  assert.equal(day({ now, history }), '2027-01-21');
  assert.equal(day({ now, age: 60 * MINUTE, history }), '2027-01-19');
  assert.equal(day({ now, age: 120 * MINUTE, history }), '2027-01-20');
  assert.equal(day({ now, age: 60 * MINUTE, history, isOpen: () => false }), '2027-01-21');
});

test('E7: both age limits are inclusive, and one millisecond beyond is refused', () => {
  const now = at('2027-01-20T10:00Z');
  assert.equal(run({ now, age: CONFIG.MAX_OP_AGE }).effectiveAt, now - CONFIG.MAX_OP_AGE);
  assert.throws(() => run({ now, age: CONFIG.MAX_OP_AGE + 1 }), { code: 'OP_TOO_OLD' });
  assert.throws(() => run({ now, age: -CONFIG.CLOCK_SKEW - 1 }), { code: 'OP_INVALID_TIME' });
  // A tap claimed after it was sent is never placed in the future.
  assert.equal(run({ now, age: -CONFIG.CLOCK_SKEW }).effectiveAt, now);
});

test('E8: a device clock a year out changes nothing while it agrees with itself', () => {
  const op = { now: at('2027-02-01T12:30Z'), age: 31 * MINUTE, zone: 'Etc/GMT+12' };
  for (const shift of [-365, 365]) assert.deepEqual(run({ ...op, shift: shift * 1440 * MINUTE }), run(op));
});

test('dates are always four, two and two digits, and an unknown zone is an error, not a guess', () => {
  assert.equal(day({ now: at('2027-09-05T00:00Z') }), '2027-09-05');
  assert.throws(() => day({ now: at('2027-09-05T00:00Z'), zone: 'Nowhere/None' }), RangeError);
});
