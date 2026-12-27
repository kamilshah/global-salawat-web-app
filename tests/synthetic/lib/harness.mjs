// Test harness: injected clock, an oracle that tallies only what the server reported as accepted, and a seeded PRNG.
import assert from 'node:assert/strict';
import { Ledger } from './ledger.mjs';

export const T0 = Date.UTC(2027, 0, 10, 9, 0, 0); // 2027-01-10, synthetic
export function makeClock(start = T0) {
  let t = start; const f = () => t; f.set = (x) => { t = x; }; f.advance = (ms) => { t += ms; }; return f;
}
export function setup({ params, faults, tz = 'UTC', accounts = ['acc-a', 'acc-b'] } = {}) {
  const clock = makeClock();
  const ledger = new Ledger({ clock, params, faults });
  for (const id of accounts) ledger.createAccount(id, tz);
  return { clock, ledger, oracle: new Oracle() };
}
/** Counts each distinct accepted op once (a replay returns the same submissionId and is not recounted). */
export class Oracle {
  constructor() { this.seen = new Set(); this.netUnits = 0; this.perAccount = {}; this.perGroup = {}; }
  record(accountId, res, units, groupId = null) {
    if (!res.ok) return res;
    if (groupId !== null && res.groupId !== groupId) throw new assert.AssertionError({ message: `server attributed ${res.groupId} but the client asked for ${groupId}` });
    if (groupId === null && res.groupId && units > 0) throw new assert.AssertionError({ message: `server attributed ${res.groupId} to a personal submission` });
    const key = `${accountId}|${res.submissionId}`;
    if (!this.seen.has(key)) {
      this.seen.add(key); this.netUnits += units;
      this.perAccount[accountId] = (this.perAccount[accountId] ?? 0) + units;
      const g = groupId; if (g) this.perGroup[g] = (this.perGroup[g] ?? 0) + units;
    }
    return res;
  }
}
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
