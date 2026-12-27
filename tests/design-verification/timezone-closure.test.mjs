// Design verification for #25 TD-04/TD-05 (month closure). Synthetic; no product code.
// Oracle: the platform's Intl/ICU time-zone rules, scanned instant by instant. The claim under test is the closed form
//   CLOSE_ELIGIBLE_AT(M) = (M+1)-01T12:00:00Z + MONTH_GRACE   (UTC-12 is the latest local month end).
import test from 'node:test';
import assert from 'node:assert/strict';

const MIN = 60_000, H = 60 * MIN;
const ZONES = [...new Set([...Intl.supportedValuesOf('timeZone'), 'UTC', 'Etc/GMT+12', 'Etc/GMT-14', 'Pacific/Kiritimati', 'America/New_York'])];
const dateFmt = new Map(ZONES.map((z) => [z, new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' })]));
const localDate = (z, ms) => dateFmt.get(z).format(ms);        // 'YYYY-MM-DD'
const localMonth = (z, ms) => localDate(z, ms).slice(0, 7);
const bound = (y, m0) => Date.UTC(y, m0 + 1, 1) + 12 * H;      // (M+1)-01T12:00Z, m0 = zero-based month M

test('no supported zone is still in local month M at or after (M+1)-01T12:00Z, and the bound is tight (24 months, every zone)', () => {
  for (const y of [2027, 2028]) for (let m0 = 0; m0 < 12; m0++) {
    const key = `${y}-${String(m0 + 1).padStart(2, '0')}`, next = Date.UTC(y, m0 + 1, 1);
    let latest = -Infinity, earliest = Infinity, latestZone, earliestZone;
    for (const z of ZONES) {
      let last = -Infinity;
      for (let t = next - 16 * H; t <= next + 16 * H; t += 15 * MIN) if (localMonth(z, t) === key) last = t;
      assert.ok(last > -Infinity, `${z} ${key}: month not seen in scan window`);
      assert.ok(last < bound(y, m0), `${z} still in ${key} at ${new Date(last).toISOString()} (bound ${new Date(bound(y, m0)).toISOString()})`);
      if (last > latest) { latest = last; latestZone = z; }
      if (last < earliest) { earliest = last; earliestZone = z; }
    }
    assert.equal(latest, bound(y, m0) - 15 * MIN, `latest local month end should be the UTC-12 one (got ${latestZone})`);
    assert.equal(earliest, next - 14 * H - 15 * MIN, `earliest local month end should be the UTC+14 one (got ${earliestZone})`);
  }
});

test('the month a late submission is attributed to (local month of accepted time T) is never already closable at T', () => {
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const lo = Date.UTC(2027, 0, 1), span = Date.UTC(2029, 0, 1) - lo;
  for (const z of ZONES) for (let i = 0; i < 150; i++) {
    const T = lo + Math.floor(rnd() * span), L = localMonth(z, T), [y, mm] = L.split('-').map(Number);
    assert.ok(T < bound(y, mm - 1), `${z}: T=${new Date(T).toISOString()} is in ${L} but already past its closure bound`);
  }
});

test('worked examples: instants at which local January/March months start and end (UTC+14, UTC, UTC-12, DST)', () => {
  const firstInstantIn = (z, key, from, to) => { for (let t = from; t <= to; t += MIN) if (localMonth(z, t) === key) return new Date(t).toISOString(); };
  assert.equal(firstInstantIn('Pacific/Kiritimati', '2027-02', Date.UTC(2027, 0, 31) - 2 * H, Date.UTC(2027, 1, 2)), '2027-01-31T10:00:00.000Z');
  assert.equal(firstInstantIn('UTC', '2027-02', Date.UTC(2027, 0, 31), Date.UTC(2027, 1, 2)), '2027-02-01T00:00:00.000Z');
  assert.equal(firstInstantIn('Etc/GMT+12', '2027-02', Date.UTC(2027, 0, 31), Date.UTC(2027, 1, 2)), '2027-02-01T12:00:00.000Z');
  assert.equal(firstInstantIn('America/New_York', '2027-03', Date.UTC(2027, 2, 1) - 12 * H, Date.UTC(2027, 2, 2)), '2027-03-01T05:00:00.000Z');
  assert.equal(firstInstantIn('America/New_York', '2027-04', Date.UTC(2027, 3, 1) - 12 * H, Date.UTC(2027, 3, 2)), '2027-04-01T04:00:00.000Z');
});

test('DST days are 23 h and 25 h long in America/New_York (2027); both sides of the change keep one local date', () => {
  const minutesOn = (z, d, from) => { let n = 0; for (let t = from; t < from + 72 * H; t += MIN) if (localDate(z, t) === d) n++; return n; };
  assert.equal(minutesOn('America/New_York', '2027-03-14', Date.UTC(2027, 2, 13)), 23 * 60);
  assert.equal(minutesOn('America/New_York', '2027-11-07', Date.UTC(2027, 10, 6)), 25 * 60);
  assert.equal(localDate('America/New_York', Date.parse('2027-03-14T06:59:00Z')), '2027-03-14');
  assert.equal(localDate('America/New_York', Date.parse('2027-03-14T07:00:00Z')), '2027-03-14');
});
