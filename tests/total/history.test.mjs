// 10,000 random steps of people who count, correct and delete their accounts, with batches and changes of the step in between,
// against a small model that works everything out on its own (#121; PB-08 of #57). Local SQLite, not Cloudflare D1.
import assert from 'node:assert/strict';
import test from 'node:test';
import { drift, snapshot } from '../submissions/lib/oracle.mjs';
import { HOUR, VALUES, open } from './lib/total.mjs';

/** A small repeatable random source (mulberry32). */
function random(seed) {
  let a = seed;
  return (n) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

async function history(seed, steps) {
  const pick = random(seed);
  const s = open();
  const values = { ...VALUES, PUB_STEP: 1 + pick(12), PUB_MIN_DELTA: 1 + pick(15) };
  const model = { gross: 0, corrected: 0, now: new Set(), ever: new Set(), shown: null, slot: 0, entries: [] };
  let people = ['p1', 'p2', 'p3', 'p4', 'p5'];
  let next = 6;
  let prev = snapshot(s.sqlite);
  const seen = {};
  for (let i = 0; i < steps; i += 1) {
    const who = people[pick(people.length)];
    const what = pick(20);
    let did;
    const falling = i % 40 > 25; // people mostly correct for a while, so that the total also goes down
    if (what < (falling ? 2 : 9)) {
      const [units, month] = [1 + pick(9), ['2027-01', '2027-02'][pick(2)]];
      model.entries.push({ who, month, id: s.count(who, units, month), left: units });
      model.gross += units;
      did = 'count';
    } else if (what < 13) {
      const own = model.entries.filter((e) => e.who === who && e.left > 0);
      if (!own.length) continue;
      const entry = own[pick(own.length)];
      const units = falling ? entry.left : 1 + pick(entry.left);
      s.correct(who, entry.id, units, entry.month);
      entry.left -= units;
      model.corrected += units;
      did = 'correct';
    } else if (what === 13) {
      await s.remove(who);
      model.entries = model.entries.filter((e) => e.who !== who);
      people = people.filter((p) => p !== who).concat(`p${next}`); // somebody new in their place
      next += 1;
      did = 'delete';
    } else if (what === 14) {
      values.PUB_STEP = 1 + pick(12);
      did = 'step';
    } else {
      s.clock.now += [0, HOUR, HOUR, 5 * HOUR, -HOUR][pick(5)];
      const slot = Math.floor(s.clock.now / HOUR);
      const rounded = Math.floor((model.gross - model.corrected) / values.PUB_STEP) * values.PUB_STEP;
      const enough = model.now.size >= values.PUB_MIN_CONTRIBUTORS && model.ever.size >= values.PUB_MIN_TOTAL_CONTRIBUTORS && Math.abs(rounded - (model.shown ?? 0)) >= values.PUB_MIN_DELTA;
      did = slot < model.slot ? 'SLOT_AHEAD' : slot === model.slot ? 'SLOT_USED' : enough ? 'PUBLISHED' : 'NOT_YET';
      const up = rounded > (model.shown ?? 0);
      assert.equal(await s.total(values).run(), did, `seed ${seed}, step ${i}`);
      model.slot = Math.max(model.slot, slot);
      if (did === 'PUBLISHED') { model.shown = rounded; model.now.clear(); seen[up ? 'up' : 'down'] = (seen[up ? 'up' : 'down'] ?? 0) + 1; }
    }
    if (did === 'count' || did === 'correct') { model.now.add(who); model.ever.add(who); }
    seen[did] = (seen[did] ?? 0) + 1;
    const where = `seed ${seed}, step ${i}, ${did}`;
    // I1 to I9 from the rows, then the numbers of the model.
    assert.deepEqual(drift(s.sqlite, { now: 1e15, retention: 1, prev }), [], where);
    prev = snapshot(s.sqlite);
    assert.deepEqual([prev.global, s.shown(), s.people()[1], s.sqlite.prepare('SELECT n FROM total_cohort').get().n], [{ gross: model.gross, corrected: model.corrected }, model.shown, model.now.size, model.ever.size], where);
  }
  return seen;
}

test('10,000 random steps: after each one the invariants hold, and every number is that of the model', async () => {
  const total = {};
  for (let seed = 1; seed <= 120; seed += 1) for (const [k, n] of Object.entries(await history(seed, 100))) total[k] = (total[k] ?? 0) + n;
  assert.ok(['count', 'correct', 'delete', 'step', 'PUBLISHED', 'NOT_YET', 'SLOT_USED', 'SLOT_AHEAD'].reduce((sum, k) => sum + total[k], 0) >= 10_000, JSON.stringify(total));
  for (const kind of ['delete', 'step', 'up', 'down', 'NOT_YET', 'SLOT_USED', 'SLOT_AHEAD']) assert.ok(total[kind] >= 50, JSON.stringify(total));
});
