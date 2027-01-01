// Counting for a group, correcting it, and what members see of it (#134 scope 7 to 9). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, people, said } from './lib/people.mjs';

const NO_MEMBER = [403, 'GROUP_MEMBERSHIP_INVALID'];

/** Everybody is in a group that the first made. today: the day of a person in London. */
async function group(t, n, more) {
  const s = await people(t, n, more);
  s.clock.now = Date.UTC(new Date(s.clock.now).getUTCFullYear(), new Date(s.clock.now).getUTCMonth() + 1, 10, 12); // so that a test of a few days stays in one month
  const [p, ...others] = s.everybody;
  const id = await p.create();
  const token = await p.link(id, 30);
  for (const x of others) await x.join(token);
  const today = (await p.get('/v1/me/totals')).body.today;
  const refOf = (x) => s.all('SELECT ref FROM group_members WHERE group_id = ? AND account_id = ?', id, x.id)[0]?.ref;
  const ledger = () => s.all('SELECT account_id, group_id, units FROM ledger ORDER BY id').map((r) => Object.values(r));
  const shared = () => s.all('SELECT gross_added_units - corrected_units AS n FROM global_counter')[0].n;
  return { ...s, id, token, today, refOf, ledger, shared };
}

/** The figure of each member on a page, by their reference. */
const figures = (page) => Object.fromEntries(page.members.map((m) => [m.member, m.units]));

test('a count for a group counts once for the person, the group and everybody', async (t) => {
  const { everybody: [p, q], id, today, refOf, shared, clock } = await group(t, 2);
  await p.count(5, id);
  await q.count(7, id);
  await q.count(3, id);
  await p.count(20);
  await p.count(4, await p.create('Other'));
  assert.deepEqual([await p.lifetime(), await q.lifetime(), shared()], [29, 10, 39]);
  clock.now += DAY;
  const page = await p.page(id);
  assert.deepEqual([page.total_units, page.month], [15, today.slice(0, 7)]);
  assert.deepEqual(figures(page), { [refOf(p)]: 5, [refOf(q)]: 10 });
  assert.deepEqual(page.contributions, [{ date: today, units: 5 }]);
  assert.deepEqual((await q.get('/v1/groups')).body.groups[0].total_units, 15);
});

test('no date of another member is in any answer, and one’s own entries come by day', async (t) => {
  const { everybody: [p, q], id, clock } = await group(t, 2);
  const day = () => new Date(clock.now).toISOString().slice(0, 10);
  const theirs = [day()];
  await q.count(7, id);
  clock.now += DAY;
  theirs.push(day());
  await q.count(8, id);
  clock.now += DAY;
  const own = day();
  await p.count(5, id);
  clock.now += DAY;
  for (const answer of [await p.get('/v1/group', { 'x-group': id }), await p.get('/v1/groups')]) {
    assert.deepEqual([answer.status, ...theirs.filter((date) => answer.text.includes(date))], [200]);
  }
  const page = await p.page(id);
  assert.deepEqual(page.contributions, [{ date: own, units: 5 }]);
  assert.deepEqual(page.members.map((m) => m.units).sort((a, b) => a - b), [5, 15]);
  for (const m of page.members) assert.deepEqual(Object.keys(m).sort(), ['may_invite', 'member', 'name', 'owner', 'units', 'you']);
});

test('what others counted or corrected shows from the next day on, in their figure and in every total, and one’s own at once', async (t) => {
  const { everybody: [p, q], id, refOf, clock } = await group(t, 2);
  const told = async (x) => { const page = await x.page(id); return [page.total_units, (await x.get('/v1/groups')).body.groups.find((g) => g.group === id).total_units, page.members.find((m) => m.member === refOf(p)).units, page.members.find((m) => m.member === refOf(q)).units]; };
  const other = await p.create('Other');
  await q.join(await p.link(other));
  await q.count(1, other); // changes nothing here
  await p.count(5, id);
  const entry = await q.count(7, id);
  assert.deepEqual([await told(p), await told(q)], [[5, 5, 5, 0], [7, 7, 0, 7]]);
  clock.now += DAY / 2 - 1; // the last moment of the day
  assert.deepEqual(await told(p), [5, 5, 5, 0]);
  clock.now += 1;
  assert.deepEqual([await told(p), await told(q)], [[12, 12, 5, 7], [12, 12, 5, 7]]);
  await q.correct(entry, 3);
  assert.deepEqual([await told(p), await told(q)], [[12, 12, 5, 7], [9, 9, 5, 4]]);
  await q.post('leave', { group: id }); // leaving doesn't make it known sooner
  assert.equal((await p.page(id)).total_units, 12);
  clock.now += DAY;
  assert.equal((await p.page(id)).total_units, 9);
});

test('the total reads only what was counted since the day began, however much the group holds', async (t) => {
  let asked = [];
  const wrap = (db) => ({ ...db, all: async (...a) => { asked.push(a); return db.all(...a); } });
  const s = await group(t, 2, { wrap });
  const [p] = s.everybody;
  await p.count(1, s.id);
  for (const look of [() => p.get('/v1/groups'), () => p.page(s.id)]) {
    asked = [];
    await look();
    const [sql, ...values] = asked.find(([text]) => text.includes('AS total_units'));
    const steps = s.all(`EXPLAIN QUERY PLAN ${sql}`, ...values).map((r) => r.detail).filter((detail) => /ledger/.test(detail));
    assert.deepEqual(steps.map((detail) => detail.replace(/^SEARCH \S+ /, '')), ['USING INDEX ledger_group_accepted (group_id=? AND accepted_at>?)']);
  }
});

test('while the account of somebody who corrected today is being deleted, the total is never too low', async (t) => {
  const { everybody: [p, q], id, sqlite, clock } = await group(t, 2);
  await p.count(1, id);
  const entry = await q.count(10, id);
  await q.correct(entry, 7);
  sqlite.exec(`UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-02' WHERE id = '${q.id}'; UPDATE accounts SET entry_stored = 1 WHERE id = '${q.id}'`);
  for (const rows of [2, 1, 0]) { // as the steps do it, the newest first
    assert.deepEqual([rows, (await p.page(id)).total_units, (await p.get('/v1/groups')).body.groups[0].total_units], [rows, 4, 4]);
    sqlite.exec(`DELETE FROM ledger WHERE id IN (SELECT id FROM ledger WHERE account_id = '${q.id}' ORDER BY id DESC LIMIT 1)`);
  }
  clock.now += DAY;
  assert.equal((await p.page(id)).total_units, 4);
});

test('a correction takes it off everywhere, also after leaving, and a day with nothing left is not shown', async (t) => {
  const { everybody: [p, q], id, today, refOf, shared, clock } = await group(t, 2);
  const [one, two] = [await p.count(5, id), await q.count(7, id)];
  assert.equal((await p.correct(one, 2)).status, 201);
  assert.deepEqual((await p.page(id)).contributions, [{ date: today, units: 3 }]);
  await q.post('leave', { group: id });
  assert.equal((await q.correct(two, 7)).status, 201);
  assert.deepEqual([await p.lifetime(), await q.lifetime(), shared()], [3, 0, 3]);
  await p.correct(one, 3);
  clock.now += DAY;
  const page = await p.page(id);
  assert.deepEqual([page.total_units, page.contributions, figures(page)], [0, [], { [refOf(p)]: 0 }]);
});

test('who has left or been removed has no figure, and the total keeps their number', async (t) => {
  const { everybody: [p, q, r], id, refOf, clock } = await group(t, 3);
  await p.count(1, id);
  await q.count(7, id);
  await r.count(20, id);
  const [left, removed] = [refOf(q), refOf(r)];
  clock.now += DAY;
  await q.post('leave', { group: id });
  await p.post('remove', { group: id, member: removed });
  const { text } = await p.get('/v1/group', { 'x-group': id });
  const page = JSON.parse(text);
  assert.deepEqual([figures(page), page.total_units, page.contributions.map((c) => c.units)], [{ [refOf(p)]: 1 }, 28, [1]]);
  for (const ref of [left, removed]) assert.ok(!text.includes(ref));
});

test('who comes back on a later day starts again from nothing, also when they correct what they counted before', async (t) => {
  const { everybody: [p, q], id, token, refOf, clock } = await group(t, 2);
  const entry = await q.count(7, id);
  await q.post('leave', { group: id });
  clock.now += DAY;
  await q.join(token);
  await q.correct(entry, 2);
  await q.count(4, id);
  assert.deepEqual([(await q.page(id)).contributions.map((c) => c.units), figures(await q.page(id))[refOf(q)]], [[4], 4]);
  clock.now += DAY;
  const page = await p.page(id);
  assert.deepEqual([figures(page), page.total_units], [{ [refOf(p)]: 0, [refOf(q)]: 4 }, 9]);
});

test('figures are of this month, from A to Z and never by amount, and one’s own days are the newest first', async (t) => {
  const { everybody: [p, q, r], id, clock, refOf, sqlite } = await group(t, 3);
  for (const [x, name] of [[p, 'Cloud'], [q, 'Amber'], [r, 'Birch']]) sqlite.prepare('UPDATE accounts SET display_name = ? WHERE id = ?').run(name, x.id);
  for (const x of [p, q]) await x.count(9, id); // in an earlier month, below
  const start = new Date(clock.now);
  clock.now = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 7, 12);
  const [first, second] = [clock.now, clock.now + DAY].map((ms) => new Date(ms).toISOString().slice(0, 10));
  for (const [x, units] of [[p, 5], [q, 50], [r, 1]]) await x.count(units, id);
  clock.now += DAY;
  for (const [x, units] of [[r, 2], [p, 40], [q, 3]]) await x.count(units, id);
  clock.now += DAY;
  const page = await p.page(id);
  assert.deepEqual(page.members.map((m) => [m.member, m.units]), [[refOf(q), 53], [refOf(r), 3], [refOf(p), 45]]);
  assert.deepEqual(page.contributions, [{ date: second, units: 40 }, { date: first, units: 5 }]);
  assert.deepEqual([page.month, page.total_units], [first.slice(0, 7), 119]);
});

test('a count for a group that the person isn’t in is refused whole, whichever group it is', async (t) => {
  const { everybody: [p, q], id, ledger, sqlite } = await group(t, 2);
  await q.post('leave', { group: id });
  const gone = await p.create('Gone');
  sqlite.exec("UPDATE groups SET state = 'DELETING', deletion_month = '2027-02' WHERE name = 'Gone'");
  const answers = [];
  for (const wanted of [id, gone, 'x', '']) { const { status, text } = await q.send(q.submission(4, wanted)); answers.push(`${status} ${text}`); }
  assert.equal(new Set(answers).size, 1);
  assert.deepEqual(said(await q.send(q.submission(4, id))), NO_MEMBER);
  assert.deepEqual(said(await q.send(q.submission(4, 5))), [400, 'VALIDATION_FAILED']);
  assert.deepEqual([ledger(), await q.lifetime()], [[], 0]);
  const again = q.submission(4, id);
  assert.deepEqual(said(await q.send(again)), NO_MEMBER);
  assert.equal((await q.send({ ...again, op_id: crypto.randomUUID(), group_id: null })).status, 201); // for themselves only
  assert.deepEqual(ledger(), [[q.id, null, 4]]);
});

test('the same op for another group, or for none, is another op', async (t) => {
  const { everybody: [p], id, ledger } = await group(t, 1);
  const other = await p.create('Other');
  const op = p.submission(4, id);
  assert.equal((await p.send(op)).status, 201);
  for (const group_id of [other, null, 'x']) assert.deepEqual(said(await p.send({ ...op, group_id })), [409, 'OP_CONFLICT']);
  assert.equal((await p.send(op)).status, 200);
  assert.deepEqual(ledger(), [[p.id, id, 4]]);
});

// Whenever the first sending is stored, no answer to the second may say that it isn't: the app would offer to add it once more.
test('a count that is stored is never answered as not stored, whatever happens in between', async (t) => {
  const ends = {
    leaves: (s, p, q) => q.post('leave', { group: s.id }),
    'is removed': (s, p, q) => p.post('remove', { group: s.id, member: s.refOf(q) }),
    'the group goes': (s) => s.sqlite.exec(`UPDATE groups SET state = 'DELETING', deletion_month = '2027-02' WHERE id = '${s.id}'`),
    'the account goes': (s, p, q) => s.sqlite.exec(`UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-02' WHERE id = '${q.id}'`),
  };
  // In which order the database looks at its rules must not matter, so also with the membership first.
  const FIRST = `CREATE TRIGGER membership_first BEFORE INSERT ON ledger WHEN NEW.group_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM group_members WHERE account_id = NEW.account_id)
    BEGIN SELECT RAISE(ABORT, 'GROUP_MEMBERSHIP_INVALID'); END`;
  let reads = null; // { left: how many reads until it happens, act }
  const wrap = (db) => ({
    all: async (...a) => { if (reads && reads.left === 0) { const { act } = reads; reads = null; await act(); } else if (reads) reads.left -= 1; return db.all(...a); },
    batch: async (steps) => { if (reads && /INSERT INTO ledger/.test(steps[1]?.[0])) { const { act } = reads; reads = null; await act(); } return db.batch(steps); },
  });
  for (const [name, end] of Object.entries(ends)) for (const first of [false, true]) {
    for (let left = 0; left < 8; left += 1) {
      const s = await group(t, 2, { wrap });
      if (first) s.sqlite.exec(FIRST);
      const [p, q] = s.everybody;
      const op = q.submission(4, s.id);
      let earlier;
      reads = { left, act: async () => { earlier = await q.send(op); await end(s, p, q); } };
      const second = await q.send(op);
      reads = null;
      const stored = s.ledger().length;
      const what = `${name}, after ${left} reads: ${earlier?.status} ${second.status} ${second.body.code}`;
      assert.ok(earlier?.status === 201 && stored === 1, what);
      if (name === 'the account goes') assert.ok([401, 409].includes(second.status) && second.body.code !== 'GROUP_MEMBERSHIP_INVALID' || second.status === 200, what);
      else assert.equal(second.status, 200, what);
    }
  }
});

test('an account that is being deleted is told that, and not that it is in no group', async (t) => {
  const { everybody: [, q], id, between, sqlite, ledger } = await group(t, 2);
  sqlite.exec("CREATE TRIGGER membership_first BEFORE INSERT ON ledger BEGIN SELECT RAISE(ABORT, 'GROUP_MEMBERSHIP_INVALID'); END");
  between.act = () => sqlite.exec(`UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-02' WHERE id = '${q.id}'`);
  assert.deepEqual([said(await q.send(q.submission(4, id))), ledger()], [[409, 'ACCOUNT_DELETING'], []]);
});

test('a refused count is counted once for the limit, so that the last one allowed is told the reason too', async (t) => {
  let left = Infinity;
  const { everybody: [, q], id } = await group(t, 2, { limits: { signIn: async () => true, account: async () => { left -= 1; return left >= 0; } } });
  await q.post('leave', { group: id });
  left = 1;
  assert.deepEqual(said(await q.send(q.submission(4, id))), [403, 'GROUP_MEMBERSHIP_INVALID']);
  assert.equal(left, 0);
});

test('a count at the moment of a removal is stored whole or refused whole', async (t) => {
  const { everybody: [p, q], id, refOf, between, ledger, all } = await group(t, 2);
  const op = q.submission(4, id);
  between.act = () => p.post('remove', { group: id, member: refOf(q) });
  assert.deepEqual(said(await q.send(op)), NO_MEMBER);
  assert.deepEqual([ledger(), all('SELECT total_units FROM group_counters'), all('SELECT count(*) AS n FROM operation_keys')], [[], [{ total_units: 0 }], [{ n: 0 }]]);
  const { token } = (await p.post('invite', { group: id, days: 1 })).body;
  between.act = () => q.join(token);
  assert.equal((await q.send(op)).status, 201);
});

test('a person’s own entries say for which group each was, and nothing of one that they left', async (t) => {
  const { everybody: [p, q], id, today, clock } = await group(t, 2);
  await q.count(1);
  await q.count(2, id);
  const entries = async () => (await q.ask('GET /v1/me/entries', { headers: { 'x-account': q.account }, query: `?date=${today}` })).body.entries.map((e) => [e.units, e.group]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(await entries(), [[1, null], [2, { name: 'Test group' }]]);
  await q.post('leave', { group: id });
  assert.deepEqual(await entries(), [[1, null], [2, { name: null }]]);
  clock.now += DAY;
  assert.equal((await p.page(id)).total_units, 2);
});
