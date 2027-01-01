// Deleting a group, stopped at every point, and what a restore does to groups (#134 scope 10 to 12). Made-up people only.
// Not Cloudflare D1, unless `npm run test:d1` runs it.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { rmSync } from 'node:fs';
import test from 'node:test';
import { localDatabase } from '../../src/db/local.mjs';
import { createDeletion } from '../../src/deletion/steps.mjs';
import { dump } from '../db/lib/database.mjs';
import { people, said } from '../groups/lib/people.mjs';
import { TEST_VALUES } from '../submissions/lib/config.mjs';
import { drift } from '../submissions/lib/oracle.mjs';

const rowsOf = (sqlite, sql, ...values) => sqlite.prepare(sql).all(...values).map((r) => ({ ...r }));
const right = (s, sqlite = s.sqlite) => assert.deepEqual(drift(sqlite, { now: s.clock.now, retention: TEST_VALUES.KEY_RETENTION }), []);

/** One owns "Blue Garden" with two and three in it; two owns another. 5 rows are for the first, one of them a correction. */
async function garden(t) {
  const s = await people(t, 4);
  // In the order in which a restore goes through them, so that each test always meets the same case. Four is in no group at first.
  const [one, two, three, four] = s.everybody.sort((a, b) => (a.id < b.id ? -1 : 1));
  const group = await one.create('Blue Garden');
  const other = await two.create('Other group');
  const token = await one.link(group);
  for (const p of [two, three]) await p.join(token);
  const first = await one.count(5, group);
  await one.correct(first, 2);
  await two.count(7, group);
  await two.count(4, other);
  await three.count(1, group);
  await three.count(9);
  await two.count(6, group);
  right(s);
  /** wrap: what stands between the steps and each database. */
  const deletion = (wrap = (db) => db, rows = 2) => createDeletion({ db: wrap(localDatabase(s.sqlite), 'main'), journal: wrap(localDatabase(s.journal), 'journal'), clock: () => s.clock.now, log: (line) => s.logs.push(line), rows });
  /** On which day each of them joined the first group. */
  const joined = (...days) => {
    s.sqlite.exec('DROP TRIGGER group_members_fixed');
    for (const [p, day] of days) s.sqlite.exec(`UPDATE group_members SET joined_day = '${day}' WHERE account_id = '${p.id}' AND group_id = '${group}'`);
  };
  return { ...s, one, two, three, four, group, other, token, deletion, joined };
}
const entries = async (s, p) => (await p.ask('GET /v1/me/entries', { headers: { 'x-account': p.account }, query: `?date=${new Date(s.clock.now).toISOString().slice(0, 10)}` })).body.entries;
/** Every table of both databases that still holds one of the words. */
const whereItIs = (s, ...words) => [s.sqlite, s.journal].flatMap((db) => rowsOf(db, "SELECT name FROM sqlite_schema WHERE type = 'table'")
  .filter(({ name }) => { const text = JSON.stringify(rowsOf(db, `SELECT * FROM ${name}`)); return words.some((word) => text.includes(word)); }).map(({ name }) => name)).sort();

function isDeleted(s, before) {
  right(s);
  assert.deepEqual(whereItIs(s, s.group), ['deleted_group_markers', 'group_deletion_entries']);
  assert.deepEqual(whereItIs(s, 'Blue Garden'), []);
  const now = dump(s.sqlite);
  assert.deepEqual({ ...now, ledger: null }, { ...before, ledger: null });
  assert.deepEqual(now.ledger, before.ledger.map((r) => ({ ...r, group_id: r.group_id === s.group ? null : r.group_id })));
  assert.deepEqual(rowsOf(s.sqlite, 'SELECT group_id, total_units, folded_units FROM group_counters'), [{ group_id: s.other, total_units: 4, folded_units: 0 }]);
}

test('an owner deletes a group with a tick: it is gone for everybody, and nobody’s own counts or the shared total change', async (t) => {
  const s = await garden(t);
  const before = dump(s.sqlite);
  const body = { group: s.group, agreed: true };
  for (const wrong of [{ group: s.group }, { group: s.group, agreed: false }, { ...body, more: 1 }]) assert.deepEqual(said(await s.one.post('delete', wrong)), [400, 'VALIDATION_FAILED']);
  assert.deepEqual(said(await s.two.post('delete', body)), [403, 'NOT_ALLOWED']);
  assert.deepEqual(said(await s.three.post('delete', { ...body, group: s.other })), [404, 'GROUP_NOT_FOUND']);
  assert.deepEqual(dump(s.sqlite), before);
  assert.deepEqual([(await s.one.post('delete', body)).status, s.logs.at(-1)], [200, { event: 'group-delete', status: 200, outcome: 'DELETED' }]);
  isDeleted(s, before);

  // Nobody can tell it from a group that never was.
  for (const p of [s.one, s.two, s.three]) {
    const [gone, never] = [await p.get('/v1/group', { 'x-group': s.group }), await p.get('/v1/group', { 'x-group': 'never' })];
    assert.deepEqual([gone.status, gone.body], [never.status, never.body]);
    assert.deepEqual(said(await p.post('delete', body)), [404, 'GROUP_NOT_FOUND']);
    assert.deepEqual(said(await p.send(p.submission(1, s.group))), [403, 'GROUP_MEMBERSHIP_INVALID']);
  }
  assert.deepEqual(said(await s.three.post('look', { token: s.token })), [410, 'INVITATION_ENDED']);
  assert.deepEqual((await s.one.get('/v1/groups')).body.groups, []);
  assert.equal(await s.one.lifetime(), 3);
  assert.ok((await entries(s, s.three)).every((e) => e.group === null));
  // A count from before can still be corrected.
  const [entry] = (await entries(s, s.three)).filter((e) => e.units === 1);
  assert.equal((await s.three.correct(entry.submission_id, 1)).status, 201);
  right(s);
});

test('a creation that is sent again after the group was deleted makes no new one', async (t) => {
  const s = await people(t, 1);
  const [p] = s.everybody;
  const key = crypto.randomUUID();
  const group = await p.create('Blue Garden', key);
  assert.equal((await p.post('delete', { group, agreed: true })).status, 200);
  assert.deepEqual(said(await p.post('create', { key, name: 'Blue Garden', agreed: true })), [404, 'GROUP_NOT_FOUND']);
  assert.deepEqual(s.all('SELECT * FROM groups'), []);
});

test('who stops being an owner between the look and the save deletes nothing, and is told so', async (t) => {
  for (const [change, answer] of [["UPDATE group_members SET role = 'MEMBER'", [403, 'NOT_ALLOWED']], ['DELETE FROM group_members', [404, 'GROUP_NOT_FOUND']]]) {
    const s = await garden(t);
    s.sqlite.exec(`UPDATE group_members SET role = 'OWNER' WHERE group_id = '${s.group}'`);
    await s.one.create('Still an owner of this');
    s.between.act = () => s.sqlite.exec(`${change} WHERE group_id = '${s.group}' AND account_id = '${s.one.id}'`);
    assert.deepEqual(said(await s.one.post('delete', { group: s.group, agreed: true })), answer);
    assert.deepEqual(s.all('SELECT state FROM groups WHERE id = ?', s.group), [{ state: 'ACTIVE' }]);
  }
});

test('stopped before or after any write, also with a member who is deleted in between, it ends the same', async (t) => {
  const points = async (stop, between = false) => {
    const s = await garden(t);
    const before = dump(s.sqlite);
    let writes = 0;
    const wrap = (db) => ({
      all: db.all,
      async batch(statements) {
        writes += 1;
        if (stop === writes - 0.5) throw new Error('stopped before');
        await db.batch(statements);
        right(s);
        if (stop === writes) throw new Error('stopped after');
      },
    });
    const run = async () => { const d = s.deletion(wrap); await d.beginGroup(s.group, s.one.id); await d.goOnGroup(s.group); };
    if (stop === undefined) await run(); else await assert.rejects(run, /stopped/);
    if (between) assert.equal((await s.three.remove()).status, 200);
    right(s);
    if (stop === 0.5) { assert.equal(s.all('SELECT state FROM groups WHERE id = ?', s.group)[0].state, 'ACTIVE'); return writes; }
    assert.deepEqual((await s.one.get('/v1/groups')).body.groups, []); // from the first step on nobody sees it
    await s.deletion().goOnAll();
    if (!between) isDeleted(s, before);
    right(s);
    assert.deepEqual(whereItIs(s, s.group), ['deleted_group_markers', 'group_deletion_entries']);
    assert.deepEqual(dump(s.sqlite).global_counter, before.global_counter);
    return writes;
  };
  const writes = await points();
  assert.equal(writes, 7); // begin, the journal, noting it, three pieces of two rows or fewer, the end
  await Promise.all(Array.from({ length: 2 * writes }, (_, i) => (i + 1) / 2).flatMap((n) => [points(n), points(n, true)]));
});

test('without the journal no count leaves the group, and it goes on once the journal is back', async (t) => {
  const s = await garden(t);
  const before = dump(s.sqlite);
  let broken = true;
  const wrap = (db, which) => ({ all: db.all, batch: async (statements) => (broken && which === 'journal' ? undefined : db.batch(statements)) }); // it only seems to store
  const deletion = s.deletion(wrap);
  await deletion.beginGroup(s.group, s.one.id);
  await assert.rejects(() => deletion.goOnGroup(s.group), /JOURNAL_ENTRY_MISSING/);
  const lines = s.logs.length;
  await deletion.goOnAll(); // reports, and does not throw
  assert.deepEqual(dump(s.sqlite), before);
  broken = false;
  await deletion.goOnAll();
  isDeleted(s, before);
  assert.deepEqual(s.logs.slice(lines), [{ event: 'deletion-waiting', outcome: 'STOPPED', reason: 'JOURNAL_ENTRY_MISSING' }, { event: 'deletion-waiting', outcome: 'DELETED' }]);
});

test('if it can’t be finished now, the group is gone for everybody all the same, and the next timer finishes it', async (t) => {
  const s = await garden(t);
  const before = dump(s.sqlite);
  s.journal.exec('ALTER TABLE group_deletion_entries RENAME TO away');
  assert.equal((await s.one.post('delete', { group: s.group, agreed: true })).status, 200);
  assert.equal(s.logs.at(-1).outcome, 'STOPPED');
  assert.deepEqual((await s.two.get('/v1/groups')).body.groups.map((g) => g.group), [s.other]);
  assert.deepEqual(new Set((await entries(s, s.three)).map((e) => JSON.stringify(e.group))), new Set(['{"name":null}', 'null']));
  s.journal.exec('ALTER TABLE away RENAME TO group_deletion_entries');
  await s.deletion().goOnAll();
  isDeleted(s, before);
});

test('two at once delete once, and going on never deletes a group that nobody asked to delete', async (t) => {
  const s = await garden(t);
  const before = dump(s.sqlite);
  assert.equal(await s.deletion().goOnGroup(s.group), 'ACTIVE');
  await s.deletion().goOnAll();
  assert.deepEqual([dump(s.sqlite), s.all('SELECT state FROM groups')], [before, [{ state: 'ACTIVE' }, { state: 'ACTIVE' }]]);
  const [a, b] = [s.deletion(undefined, 1), s.deletion(undefined, 1)];
  await Promise.all([a.beginGroup(s.group, s.one.id), b.beginGroup(s.group, s.one.id)]);
  assert.deepEqual(await Promise.all([a.goOnGroup(s.group), b.goOnGroup(s.group), b.goOnAll()]), ['DELETED', 'DELETED', undefined]);
  isDeleted(s, before);
});

test('a count or a correction at the moment of the deletion is stored whole or refused whole', async (t) => {
  const s = await garden(t);
  s.between.act = () => s.deletion().beginGroup(s.group, s.one.id);
  assert.deepEqual(said(await s.two.send(s.two.submission(8, s.group))), [403, 'GROUP_MEMBERSHIP_INVALID']);
  right(s);
  // The count was in the group when the correction looked, and isn't when it is saved. Sent again, it is taken.
  const [entry] = (await entries(s, s.three)).filter((e) => e.units === 1);
  const op = crypto.randomUUID();
  s.between.act = () => s.deletion().goOnGroup(s.group);
  assert.deepEqual(said(await s.three.correct(entry.submission_id, 1, op)), [503, 'STORAGE_TRANSIENT']);
  assert.equal((await s.three.correct(entry.submission_id, 1, op)).status, 201);
  assert.equal(await s.three.lifetime(), 9);
  right(s);
});

test('the only owner can delete their account once the group is deleted', async (t) => {
  const s = await garden(t);
  assert.deepEqual(said(await s.one.remove()), [409, 'GROUP_NEEDS_OWNER']);
  await s.one.post('delete', { group: s.group, agreed: true });
  assert.equal((await s.one.remove()).status, 200);
  right(s);
});

/** The main database as it was when this is called; the journal is not restored with it. */
function backup(t, s) {
  const path = `/tmp/restore-${crypto.randomUUID()}.sqlite`;
  s.sqlite.prepare('VACUUM INTO ?').run(path);
  t.after(() => rmSync(path, { force: true }));
  return () => {
    const restored = new DatabaseSync(path);
    restored.exec('PRAGMA foreign_keys = ON');
    return { restored, deletion: createDeletion({ db: localDatabase(restored), journal: localDatabase(s.journal), clock: () => s.clock.now, log: () => {}, rows: 2 }) };
  };
}
const NO_OWNER = "SELECT id FROM groups WHERE state <> 'ACTIVE' OR NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = groups.id AND role = 'OWNER')";

test('restored from before, a deleted group goes again, no link works, and one that the copy never had can’t be made anew', async (t) => {
  const s = await garden(t);
  await s.two.link(s.other);
  const restore = backup(t, s);
  const later = await s.three.create('Made later', '00000000-0000-4000-8000-000000000001');
  for (const [p, group] of [[s.one, s.group], [s.three, later]]) await p.post('delete', { group, agreed: true });
  const { restored, deletion } = restore();
  assert.equal(await deletion.deleteAgain(), 1);
  assert.deepEqual([rowsOf(restored, 'SELECT id FROM groups'), rowsOf(restored, 'SELECT * FROM group_invitations'), rowsOf(restored, NO_OWNER)], [[{ id: s.other }], [], []]);
  assert.deepEqual(rowsOf(restored, 'SELECT * FROM deleted_group_markers ORDER BY id'), rowsOf(s.sqlite, 'SELECT * FROM deleted_group_markers ORDER BY id'));
  assert.equal(rowsOf(restored, 'SELECT * FROM deleted_group_markers').length, 2);
  assert.deepEqual(dump(restored).ledger, dump(s.sqlite).ledger);
  right(s, restored);
  assert.equal(await deletion.deleteAgain(), 0);
});

test('restored from before, a group whose only owner is deleted again goes to who joined first and stays, or goes if nobody does', async (t) => {
  const s = await garden(t);
  const own = await s.one.create('Only mine');
  // Three joined a day before two; four, who is in the journal too, before both.
  const { four } = s;
  await four.join(await s.one.link(s.group));
  s.joined([four, '2027-01-01'], [s.three, '2027-01-02'], [s.two, '2027-01-03']);
  const restore = backup(t, s);
  await s.one.post('delete', { group: own, agreed: true });
  s.sqlite.exec(`UPDATE group_members SET role = 'OWNER' WHERE group_id = '${s.group}' AND account_id = '${s.two.id}'`);
  for (const p of [s.one, four]) assert.equal((await p.remove()).status, 200);
  // As if the entry of the group had not been written: it goes all the same, and gets one.
  s.journal.exec('DROP TRIGGER group_deletion_entries_no_delete; DELETE FROM group_deletion_entries');

  const { restored, deletion } = restore();
  assert.equal(await deletion.deleteAgain(), 2);
  assert.deepEqual(rowsOf(restored, "SELECT group_id, account_id FROM group_members WHERE role = 'OWNER' ORDER BY group_id"), [{ group_id: s.group, account_id: s.three.id }, { group_id: s.other, account_id: s.two.id }].sort((a, b) => (a.group_id < b.group_id ? -1 : 1)));
  assert.deepEqual([rowsOf(restored, NO_OWNER), rowsOf(s.journal, 'SELECT group_id FROM group_deletion_entries')], [[], [{ group_id: own }]]);
  right(s, restored);
});

test('two owners who are both deleted again leave the group to a member, and on the same day the lowest reference decides', async (t) => {
  const s = await garden(t);
  await s.four.join(await s.one.link(s.group));
  s.sqlite.exec(`UPDATE group_members SET role = 'OWNER' WHERE group_id = '${s.group}' AND account_id = '${s.two.id}'`);
  const restore = backup(t, s);
  await s.two.post('delete', { group: s.other, agreed: true });
  await s.one.remove();
  await s.two.post('delete', { group: s.group, agreed: true });
  await s.two.remove();
  s.journal.exec(`DROP TRIGGER group_deletion_entries_no_delete; DELETE FROM group_deletion_entries WHERE group_id = '${s.group}'`);
  const { restored, deletion } = restore();
  await deletion.deleteAgain();
  const members = rowsOf(restored, 'SELECT ref, role FROM group_members WHERE group_id = ? ORDER BY ref', s.group);
  assert.deepEqual(members.map((m) => m.role), ['OWNER', 'MEMBER']);
  right(s, restored);
});

test('another owner keeps the group as it is, and nobody else becomes one', async (t) => {
  const s = await garden(t);
  s.sqlite.exec(`UPDATE group_members SET role = 'OWNER' WHERE group_id = '${s.group}' AND account_id = '${s.three.id}'`);
  s.joined([s.two, '2020-01-01']); // would be the first, if one were needed
  const restore = backup(t, s);
  await s.one.remove();
  const { restored, deletion } = restore();
  assert.equal(await deletion.deleteAgain(), 1);
  assert.deepEqual(rowsOf(restored, "SELECT account_id FROM group_members WHERE group_id = ? AND role = 'OWNER'", s.group), [{ account_id: s.three.id }]);
});

test('restored from before, what a deleted group was for is nowhere after the deletions are done again', async (t) => {
  const s = await garden(t);
  await s.one.post('about', { group: s.group, about: 'Made-up purpose words', from: '' });
  const restore = backup(t, s);
  await s.one.post('delete', { group: s.group, agreed: true });
  const { restored, deletion } = restore();
  await deletion.deleteAgain();
  assert.ok(!JSON.stringify(rowsOf(restored, 'SELECT * FROM groups')).includes('Made-up purpose'));
});

test('restored from before, a report loses again what was deleted since', async (t) => {
  const s = await garden(t);
  const member = (await s.one.page(s.group)).members.find((m) => !m.you).member;
  const report = (p, body) => p.post('report', { key: crypto.randomUUID(), subject: 'GROUP', reason: 'ABUSE', words: 'Secret made-up words', ...body });
  await report(s.one, { group: s.group, subject: 'MEMBER', member });
  await report(s.three, { group: s.group });
  await report(s.two, { group: s.other });
  const restore = backup(t, s);
  await s.one.post('delete', { group: s.group, agreed: true });
  await s.two.post('delete', { group: s.other, agreed: true });
  await s.two.remove();
  const { restored, deletion } = restore();
  await deletion.deleteAgain();
  const all = 'SELECT * FROM reports ORDER BY id';
  assert.deepEqual(rowsOf(restored, all), rowsOf(s.sqlite, all));
  assert.ok(!/Secret|Blue|Other group/.test(JSON.stringify(rowsOf(restored, all))));
});
