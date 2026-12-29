// Random steps of people who make groups, invite, join, leave, remove, hand over, count, correct and delete groups and accounts, all
// through the server, against a small model that works everything out on its own (#134). After each one I1 to I9 hold, and every
// total and group page is that of the model. Made-up people only. Not Cloudflare D1, unless `npm run test:d1` runs it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { TEST_VALUES } from '../submissions/lib/config.mjs';
import { drift, snapshot } from '../submissions/lib/oracle.mjs';
import { GROUP_SETTINGS, people } from './lib/people.mjs';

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
const sum = (list) => list.reduce((total, n) => total + n, 0);

async function history(t, seed, steps, seen) {
  const pick = random(seed);
  const one = (list) => list[pick(list.length)];
  const s = await people(t, 4);
  const everybody = s.everybody.map((p, i) => ({ p, name: `person ${i + 1}`, n: i + 1 }));
  const groups = []; // { id, members: Map of a person to whether they own it, total }
  const entries = []; // { who, group, left, id }
  let gone = 0; // units of deleted accounts
  let prev = snapshot(s.sqlite);
  const sole = (g, who) => g.members.get(who) && [...g.members.values()].filter(Boolean).length === 1;
  const live = () => groups.filter((g) => g.members);
  const inHowMany = (who) => live().filter((g) => g.members.has(who)).length;
  const refOf = async (owner, g, who) => (await who.p.page(g.id)).members.find((m) => m.you).member;

  const acts = {
    async create(who) {
      if (live().length > 3) return null;
      const { status, body } = await who.p.post('create', { key: crypto.randomUUID(), name: 'Test group', agreed: true });
      assert.equal(status, inHowMany(who) < GROUP_SETTINGS.MAX_GROUPS ? 201 : 422, body.code);
      if (status === 422) return status;
      groups.push({ id: body.group, members: new Map([[who, true]]), total: 0 });
      return status;
    },
    async join(who) {
      const g = one(live());
      if (!g) return null;
      const [owner] = [...g.members].find(([, owns]) => owns);
      if (pick(2)) await owner.p.post('withdraw', { group: g.id });
      const token = await owner.p.link(g.id);
      if (!token) return null; // there are links enough
      const { status } = await who.p.join(token);
      assert.equal(status, g.members.has(who) || inHowMany(who) < GROUP_SETTINGS.MAX_GROUPS ? 200 : 422);
      if (status === 200 && !g.members.has(who)) g.members.set(who, false);
      return status;
    },
    async leave(who) {
      const g = one(live().filter((x) => x.members.has(who)));
      if (!g) return null;
      const { status } = await who.p.post('leave', { group: g.id });
      assert.equal(status, sole(g, who) ? 409 : 200);
      if (status === 200) g.members.delete(who);
      return status;
    },
    async change(who) { // hands over, or takes back; or removes
      const g = one(live().filter((x) => x.members.get(who)));
      const other = g && one([...g.members.keys()]);
      if (!g || other === who) return null;
      const member = await refOf(who, g, other);
      if (pick(2)) {
        g.members.delete(other);
        return (await who.p.post('remove', { group: g.id, member })).status;
      }
      g.members.set(other, !g.members.get(other));
      return (await who.p.post('member', { group: g.id, member, owner: g.members.get(other), may_invite: false })).status;
    },
    async count(who) {
      const g = pick(4) ? one(groups) : undefined; // also one that is deleted, or that they are not in
      const units = 1 + pick(9);
      const body = who.p.submission(units, g?.id ?? null);
      const answer = await who.p.send(body);
      const may = !g || Boolean(g.members?.has(who));
      assert.equal(answer.status, may ? 201 : 403);
      if (!may) return 403;
      entries.push({ who, group: g ?? null, left: units, id: answer.body.submission_id });
      if (g) g.total += units;
      if (!pick(3)) assert.equal((await who.p.send(body)).body.submission_id, answer.body.submission_id); // a repeat counts nothing
      return 201;
    },
    async correct(who) {
      const e = one(entries.filter((x) => x.who === who && x.left));
      if (!e) return null;
      const units = 1 + pick(e.left);
      const { status } = await who.p.correct(e.id, units);
      e.left -= units;
      if (e.group) e.group.total -= units;
      return status;
    },
    async deleteGroup(who) {
      const g = one(live().filter((x) => x.members.has(who)));
      if (!g || pick(2)) return null;
      const { status } = await who.p.post('delete', { group: g.id, agreed: true });
      assert.equal(status, g.members.get(who) ? 200 : 403);
      if (status === 200) { g.members = null; for (const e of entries) if (e.group === g) e.group = null; }
      return status;
    },
    async deleteAccount(who) {
      if (pick(3)) return null;
      const { status } = await who.p.remove();
      const holds = live().some((g) => sole(g, who));
      assert.equal(status, holds ? 409 : 200);
      if (holds) return 409;
      for (const g of live()) g.members.delete(who);
      gone += sum(entries.splice(0, entries.length, ...entries.filter((e) => e.who !== who)).filter((e) => e.who === who).map((e) => e.left));
      everybody.splice(everybody.indexOf(who), 1, { p: await s.person(who.n), n: who.n }); // the same made-up person signs up anew
      return 200;
    },
  };
  const often = ['create', 'join', 'join', 'join', 'leave', 'change', 'change', 'count', 'count', 'count', 'count', 'correct', 'correct', 'deleteGroup', 'deleteAccount'];

  for (let i = 0; i < steps; i += 1) {
    const what = one(often);
    const status = await acts[what](one(everybody));
    if (status === null) continue;
    seen[`${what} ${status}`] = (seen[`${what} ${status}`] ?? 0) + 1;
    const where = `seed ${seed}, step ${i}, ${what} ${status}`;
    assert.deepEqual(drift(s.sqlite, { now: s.clock.now, retention: TEST_VALUES.KEY_RETENTION, prev }), [], where);
    prev = snapshot(s.sqlite);
    assert.equal(prev.global.gross - prev.global.corrected, gone + sum(entries.map((e) => e.left)), where);
    assert.deepEqual(Object.fromEntries(Object.values(prev.groups).map((g) => [g.id, g.total])), Object.fromEntries(live().map((g) => [g.id, g.total])), where);
    const who = one(everybody);
    const own = entries.filter((e) => e.who === who);
    assert.equal(await who.p.lifetime(), sum(own.map((e) => e.left)), where);
    const list = (await who.p.get('/v1/groups')).body.groups;
    assert.deepEqual(list.map((g) => [g.group, g.owner, g.only_owner, g.total_units]), live().filter((g) => g.members.has(who)).map((g) => [g.id, g.members.get(who), Boolean(sole(g, who)), g.total]).sort((a, b) => (a[0] < b[0] ? -1 : 1)), where);
    for (const { group } of list) {
      const g = live().find((x) => x.id === group);
      const page = await who.p.page(group);
      const left = (test) => sum(entries.filter((e) => e.group === g && test(e.who)).map((e) => e.left));
      const lines = [...g.members.keys()].map((m) => left((x) => x === m)).concat(left((x) => !g.members.has(x))).filter(Boolean);
      assert.deepEqual(page.contributions.map((l) => l.units).sort(), lines.sort(), where);
      assert.deepEqual([page.members.length, page.contributions.find((l) => l.member === page.members.find((m) => m.you).member)?.units ?? 0], [g.members.size, left((x) => x === who)], where);
    }
  }
}

test('random steps: after each one the invariants hold, and every total and page is that of the model', { concurrency: 1 }, async (t) => {
  const seen = {};
  const runs = Number(process.env.GROUP_HISTORIES ?? 40);
  for (let seed = 1; seed <= runs; seed += 1) await history(t, seed, 120, seen);
  const missing = ['create 201', 'join 200', 'leave 200', 'leave 409', 'change 200', 'count 201', 'count 403', 'correct 201', 'deleteGroup 200', 'deleteGroup 403', 'deleteAccount 200', 'deleteAccount 409'].filter((kind) => !(seen[kind] >= runs / 4));
  assert.deepEqual(missing, [], JSON.stringify(seen));
});
