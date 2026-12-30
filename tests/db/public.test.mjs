// What the database itself guarantees about public groups (#151). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { migrate } from '../../src/db/migrate.mjs';
import { MIGRATIONS, insert, open } from './lib/database.mjs';

const REF = (n) => String(n).repeat(32);
function group(id = 'g-1', visibility = 'PUBLIC', db = open()) {
  db.exec("UPDATE accounts SET display_name = 'Name of ' || id");
  insert(db, 'groups', { id, name: 'Test group', created_day: '2027-01-01', ...(visibility && { visibility }) });
  insert(db, 'group_members', { group_id: id, account_id: 'acct-1', ref: REF(id.at(-1)), role: 'OWNER', may_invite: 1, joined_day: '2027-01-01', words_version: 'v1' });
  db.exec(`UPDATE groups SET state = 'ACTIVE' WHERE id = '${id}'`);
  return db;
}
const member = (db, more) => insert(db, 'group_members', { group_id: 'g-1', account_id: 'acct-2', ref: REF(9), role: 'MEMBER', may_invite: 0, joined_day: '2027-01-01', words_version: 'v1', ...more });
const link = (db, group_id) => insert(db, 'group_invitations', { token_hash: 'a'.repeat(64), group_id, ends_at: 5000 });

test('a group is private unless it is made public, and no statement changes that', () => {
  const db = group('g-1', null);
  assert.equal(db.prepare("SELECT visibility FROM groups WHERE id = 'g-1'").get().visibility, 'PRIVATE');
  assert.throws(() => db.exec("UPDATE groups SET visibility = 'PUBLIC' WHERE id = 'g-1'"), /GROUP_KIND_FIXED/);
  group('g-2', 'PUBLIC', db);
  assert.throws(() => db.exec("UPDATE groups SET visibility = 'PRIVATE' WHERE id = 'g-2'"), /GROUP_KIND_FIXED/);
  assert.throws(() => db.exec("REPLACE INTO groups (id, name, created_day, visibility) VALUES ('g-1', 'Other', '2027-01-01', 'PUBLIC')"), /GROUP_EXISTS/);
  assert.throws(() => insert(db, 'groups', { id: 'g-3', name: 'Third', created_day: '2027-01-01', visibility: 'OPEN' }), /CHECK/);
});

test('a public group takes no link, and only its owners have the right to invite', () => {
  const db = group();
  assert.throws(() => link(db, 'g-1'), /GROUP_PUBLIC/);
  assert.throws(() => member(db, { may_invite: 1 }), /GROUP_PUBLIC/);
  member(db);
  assert.throws(() => db.exec("UPDATE group_members SET may_invite = 1 WHERE account_id = 'acct-2'"), /GROUP_PUBLIC/);
  db.exec("UPDATE group_members SET role = 'OWNER', may_invite = 1 WHERE account_id = 'acct-2'");
  assert.throws(() => db.exec("UPDATE group_members SET role = 'MEMBER' WHERE account_id = 'acct-2'"), /GROUP_PUBLIC/);
  db.exec("UPDATE group_members SET role = 'MEMBER', may_invite = 0 WHERE account_id = 'acct-2'");
  group('g-2', 'PRIVATE', db);
  link(db, 'g-2');
  assert.throws(() => db.exec("UPDATE group_invitations SET group_id = 'g-1'"), /GROUP_PUBLIC/);
});

test('who is not an owner adds at most 10,000 a day to a public group, as the database itself sees to', () => {
  const db = group();
  member(db);
  let n = 0;
  let first;
  const count = (units, more = {}) => insert(db, 'ledger', { public_id: crypto.randomUUID(), account_id: 'acct-2', op_id: `op-${n += 1}`, salawat_type_id: 1, kind: units > 0 ? 'ADD' : 'CORRECTION', units, source: 'TAP', group_id: 'g-1', accepted_at: 1, effective_at: 1,
    occurred_local_date: '2027-01-05', attributed_local_date: '2027-01-05', attributed_month: '2027-01', late_attribution: 0, ...(units < 0 && { corrected_submission_id: Number(first) }), ...more }).lastInsertRowid;
  count(20_000, { account_id: 'acct-1' }); // the owner
  first = count(9_999);
  count(1);
  assert.throws(() => count(1), /GROUP_DAILY_LIMIT/);
  count(-5); // what is taken off can be added again
  count(5);
  assert.throws(() => count(1), /GROUP_DAILY_LIMIT/);
  count(10_000, { attributed_local_date: '2027-01-06', occurred_local_date: '2027-01-06' });
  count(20_000, { group_id: null });
  db.exec("UPDATE group_members SET role = 'OWNER', may_invite = 1 WHERE account_id = 'acct-2'");
  count(20_000);
  db.exec("UPDATE group_members SET role = 'MEMBER', may_invite = 0 WHERE account_id = 'acct-2'");
  count(-1); // taking off is never refused, also over the limit
  group('g-2', 'PUBLIC', db);
  member(db, { group_id: 'g-2', ref: REF(8) });
  count(10_000, { group_id: 'g-2' }); // each group on its own
  group('g-3', 'PRIVATE', db);
  member(db, { group_id: 'g-3', ref: REF(7) });
  count(20_000, { group_id: 'g-3' });
});

test('who has stored a count is counted once toward the next total, as the database itself sees to', () => {
  const db = group();
  member(db);
  const figures = () => db.prepare('SELECT group_id, fresh FROM group_figures ORDER BY group_id').all().map((r) => ({ ...r }));
  const takes = () => db.prepare('SELECT account_id FROM group_takes ORDER BY account_id').all().map((r) => r.account_id);
  let n = 0;
  const count = (more = {}) => insert(db, 'ledger', { public_id: crypto.randomUUID(), account_id: 'acct-2', op_id: `op-${n += 1}`, salawat_type_id: 1, kind: 'ADD', units: 5, source: 'TAP', group_id: 'g-1', accepted_at: 1, effective_at: 1,
    occurred_local_date: '2027-01-05', attributed_local_date: '2027-01-05', attributed_month: '2027-01', late_attribution: 0, ...more }).lastInsertRowid;
  const first = count();
  count();
  count({ account_id: 'acct-1' });
  assert.deepEqual(figures(), [{ group_id: 'g-1', fresh: 2 }]);
  db.exec('UPDATE group_figures SET period = 2, fresh = 0');
  count({ kind: 'CORRECTION', units: -1, corrected_submission_id: Number(first) });
  assert.deepEqual(figures(), [{ group_id: 'g-1', fresh: 0 }]);
  count();
  count();
  assert.deepEqual(figures(), [{ group_id: 'g-1', fresh: 1 }]);
  for (const bad of ['period = 0', 'fresh = -1', 'published_units = -1']) assert.throws(() => db.exec(`UPDATE group_figures SET ${bad}`), /CHECK/, bad);
  group('g-2', 'PRIVATE', db);
  member(db, { group_id: 'g-2', ref: REF(7) });
  count({ group_id: 'g-2' });
  assert.deepEqual(figures().map((f) => f.group_id), ['g-1']);
  group('g-3', 'PUBLIC', db);
  member(db, { group_id: 'g-3', ref: REF(6) });
  count({ group_id: 'g-3' });
  db.exec("UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-02' WHERE id = 'acct-2'");
  assert.deepEqual(takes(), ['acct-1']);
  db.exec("UPDATE groups SET state = 'DELETING', deletion_month = '2027-01' WHERE id = 'g-1'");
  assert.deepEqual([takes(), figures().map((f) => f.group_id)], [[], ['g-3']]);
});

test('a public group made before totals were kept gets its row', () => {
  const before = open(MIGRATIONS.slice(0, 13));
  group('g-1', 'PUBLIC', before);
  migrate(before, MIGRATIONS);
  assert.deepEqual(before.prepare('SELECT group_id, fresh, published_units FROM group_figures').all().map((r) => ({ ...r })), [{ group_id: 'g-1', fresh: 0, published_units: null }]);
});

test('whoever is blocked can’t be put back into that group, as the database itself sees to', () => {
  const db = group();
  group('g-2', 'PUBLIC', db);
  const block = (group_id, account_id) => insert(db, 'group_blocks', { group_id, account_id, ref: REF(5) });
  block('g-1', 'acct-2');
  assert.throws(() => member(db), /GROUP_BLOCKED/);
  member(db, { group_id: 'g-2', ref: REF(8) }); // another group
  insert(db, 'accounts', { id: 'acct-3', zone: 'UTC', created_at: 0, display_name: 'Third' });
  member(db, { account_id: 'acct-3', ref: REF(7) }); // another account
  block('g-2', 'acct-1');
  block('g-2', 'acct-3');
  db.exec("UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-02' WHERE id = 'acct-3'");
  assert.equal(db.prepare('SELECT count(*) AS n FROM group_blocks').get().n, 2);
  db.exec("UPDATE groups SET state = 'DELETING', deletion_month = '2027-01' WHERE id = 'g-2'");
  assert.deepEqual(db.prepare('SELECT group_id FROM group_blocks').all().map((r) => r.group_id), ['g-1']);
});
