// What the database itself guarantees about private groups (#134). Local SQLite here; the same rules run on D1's engine in
// `npm run test:d1`. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ADD, CONFLICTS, CORRECTION, dump, insert, open as openAll } from './lib/database.mjs';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ref = (group, account) => Buffer.from(`${group}/${account}`.padEnd(16, '.')).toString('hex').slice(0, 32);
const GROUP = { id: 'g-1', name: 'Test group', created_day: '2027-01-01' };
const MEMBER = { group_id: 'g-1', account_id: 'acct-1', ref: ref('g-1', 'acct-1'), role: 'MEMBER', may_invite: 0, joined_day: '2027-01-01', words_version: 'v1' };
const LINK = { token_hash: 'a'.repeat(64), group_id: 'g-1', ends_at: 5000 };
const member = (group, account, more) => ({ ...MEMBER, group_id: group, account_id: account, ref: ref(group, account), ...more });
const add = (n, more) => ({ ...ADD, op_id: `op-${n}`, public_id: id(n), group_id: 'g-1', ...more });
const correct = (n, more) => ({ ...CORRECTION, op_id: `op-${n}`, public_id: id(n), group_id: 'g-1', ...more });
const OPEN = (group) => `UPDATE groups SET state = 'ACTIVE' WHERE id = '${group}'`;
const DELETING = (account) => `UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = '2027-02' WHERE id = '${account}'`;
const CLOSING = "UPDATE groups SET state = 'DELETING', deletion_month = '2027-02' WHERE id = 'g-1'";

const NAMED = "UPDATE accounts SET display_name = 'Name of ' || id WHERE state = 'ACTIVE'";
const third = (db) => { insert(db, 'accounts', { id: 'acct-3', zone: 'UTC', created_at: 0 }); db.exec(NAMED); };

function create(db, group, owner) {
  db.exec(NAMED);
  insert(db, 'groups', { ...GROUP, id: group });
  insert(db, 'group_members', member(group, owner, { role: 'OWNER' }));
  db.exec(OPEN(group));
}
/** g-1 is owned by acct-1 and has acct-2; g-2 is owned by acct-2 and has nobody else. */
function open() {
  const db = openAll();
  create(db, 'g-1', 'acct-1');
  create(db, 'g-2', 'acct-2');
  insert(db, 'group_members', member('g-1', 'acct-2'));
  return db;
}
const rows = (db, sql) => db.prepare(sql).all().map((r) => ({ ...r }));
const all = (db) => ({ ...dump(db), ...Object.fromEntries(['accounts', 'groups', 'group_members', 'group_invitations', 'group_counters'].map((t) => [t, rows(db, `SELECT * FROM ${t}`)])) });
function refused(db, act, why, what) {
  const before = all(db);
  assert.throws(() => (typeof act === 'string' ? db.exec(act) : act()), why, what ?? String(act));
  assert.deepEqual(all(db), before, what ?? String(act));
}
const counter = (db, group = 'g-1') => { const [r] = rows(db, `SELECT * FROM group_counters WHERE group_id = '${group}'`); return [r.total_units, r.folded_units, r.last_accepted_at]; };
const accounts = (db, group = 'g-1') => rows(db, `SELECT account_id FROM group_members WHERE group_id = '${group}' ORDER BY account_id`).map((r) => r.account_id);

test('a group comes into use only with an owner, and has a counter at nothing', () => {
  const db = openAll();
  for (const state of ['ACTIVE', 'DELETING']) refused(db, () => insert(db, 'groups', { ...GROUP, state, deletion_month: state === 'ACTIVE' ? null : '2027-02' }), /GROUP_STARTS_NEW/);
  refused(db, () => insert(db, 'groups', { ...GROUP, state: 'OTHER' }), /GROUP_STARTS_NEW/);
  create(db, 'g-2', 'acct-2');
  insert(db, 'groups', GROUP);
  assert.deepEqual(counter(db), [0, 0, null]);
  refused(db, "UPDATE groups SET state = 'OTHER' WHERE id = 'g-2'", /CHECK/);
  refused(db, OPEN('g-1'), /GROUP_NEEDS_OWNER/);
  refused(db, () => insert(db, 'group_members', MEMBER), /GROUP_NOT_ACTIVE/); // before that, only its owner
  insert(db, 'group_members', { ...MEMBER, role: 'OWNER' });
  refused(db, () => insert(db, 'group_invitations', LINK), /GROUP_NOT_ACTIVE/);
  refused(db, () => insert(db, 'ledger', add(1)), /GROUP_MEMBERSHIP_INVALID/);
  db.exec(OPEN('g-1'));
  insert(db, 'group_invitations', LINK);
});

test('a group in use is never without an owner', () => {
  const db = open();
  const demote = (account) => `UPDATE group_members SET role = 'MEMBER' WHERE group_id = 'g-1' AND account_id = '${account}'`;
  const leave = (account) => `DELETE FROM group_members WHERE group_id = 'g-1' AND account_id = '${account}'`;
  for (const sql of [demote('acct-1'), leave('acct-1'), "DELETE FROM group_members WHERE group_id = 'g-1'", DELETING('acct-1')]) refused(db, sql, /GROUP_NEEDS_OWNER/);
  db.exec("UPDATE group_members SET role = 'OWNER' WHERE group_id = 'g-1'");
  for (const sql of ["UPDATE group_members SET role = 'MEMBER' WHERE group_id = 'g-1'", "DELETE FROM group_members WHERE group_id = 'g-1'"]) refused(db, sql, /GROUP_NEEDS_OWNER/); // both at once
  db.exec(demote('acct-1'));
  refused(db, leave('acct-2'), /GROUP_NEEDS_OWNER/);
  db.exec(leave('acct-1'));
  assert.deepEqual([accounts(db), accounts(db, 'g-2')], [['acct-2'], ['acct-2']]);
});

test('nobody is in a group without a name, and the name goes when the deletion starts', () => {
  const db = open();
  insert(db, 'accounts', { id: 'acct-3', zone: 'UTC', created_at: 0 });
  refused(db, () => insert(db, 'group_members', member('g-1', 'acct-3')), /NAME_MISSING/);
  for (const name of ["''", "' n'", `'${'n'.repeat(41)}'`]) refused(db, `UPDATE accounts SET display_name = ${name} WHERE id = 'acct-3'`, /CHECK/);
  db.exec("UPDATE accounts SET display_name = 'n' WHERE id = 'acct-3'; UPDATE accounts SET display_name = NULL WHERE id = 'acct-3'"); // in no group
  refused(db, "UPDATE accounts SET display_name = NULL WHERE id = 'acct-1'", /NAME_MISSING/);
  db.exec("UPDATE group_members SET role = 'OWNER'");
  db.exec(DELETING('acct-1'));
  assert.deepEqual(rows(db, 'SELECT id, display_name FROM accounts ORDER BY id').map((r) => r.display_name), [null, 'Name of acct-2', null]);
});

test('nobody is in a group twice, and nothing takes the place of a member', () => {
  const db = open();
  third(db);
  for (const conflict of CONFLICTS) {
    refused(db, () => insert(db, 'group_members', { ...MEMBER, ref: 'f'.repeat(32) }, conflict), /MEMBER_EXISTS/, `twice ${conflict}`);
    refused(db, () => insert(db, 'group_members', { ...member('g-1', 'acct-3'), ref: MEMBER.ref }, conflict), /MEMBER_EXISTS/, `their reference ${conflict}`);
    refused(db, () => insert(db, 'groups', GROUP, conflict), /GROUP_EXISTS/, `the group ${conflict}`);
  }
  for (const set of ["group_id = 'g-2'", "account_id = 'acct-3'", "ref = '" + 'f'.repeat(32) + "'", "joined_day = '2027-01-02'", "words_version = 'v2'"]) {
    refused(db, `UPDATE OR REPLACE group_members SET ${set} WHERE group_id = 'g-1' AND account_id = 'acct-1'`, /MEMBER_FIXED/);
  }
  refused(db, "UPDATE OR REPLACE groups SET id = 'g-2' WHERE id = 'g-1'", /GROUP_FIXED/);
});

test('what is stored about a group, a member and a link is whole', () => {
  const db = open();
  third(db);
  const bad = {
    groups: [{ ...GROUP, id: 'g-3' }, [{ name: '' }, { name: 'n'.repeat(41) }, { name: ' n' }, { created_day: '2027-02-30' }, { state: 'OTHER' }, { deletion_month: '2027-02' }, { entry_stored: 1 }]],
    group_members: [member('g-1', 'acct-3'), [{ role: 'OTHER' }, { may_invite: 2 }, { joined_day: 'today' }, { ref: 'short' }, { group_id: 'g-9' }, { account_id: 'nobody' }]],
    group_invitations: [LINK, [{ token_hash: 'short' }, { group_id: 'g-9' }, { ends_at: 'soon' }]],
  };
  for (const [table, [row, changes]] of Object.entries(bad)) {
    for (const change of changes) refused(db, () => insert(db, table, { ...row, ...change }), /constraint failed|cannot store|GROUP_/, JSON.stringify(change));
    insert(db, table, row);
  }
  insert(db, 'groups', { ...GROUP, id: 'g-4', name: '🌙'.repeat(40) }); // letters, not bytes
});

test('a count for a group is stored only for a member of a group in use, and moves its counter once', () => {
  const db = open();
  insert(db, 'ledger', add(1, { units: 5, accepted_at: 2000 }));
  insert(db, 'ledger', add(2, { account_id: 'acct-2', units: 7, accepted_at: 1500 }));
  insert(db, 'ledger', add(3, { group_id: null, units: 100 }));
  insert(db, 'ledger', correct(4, { units: -2, accepted_at: 3000 }));
  assert.deepEqual([counter(db), counter(db, 'g-2')], [[10, 0, 2000], [0, 0, null]]);
  const { global_counter: [shared], account_counters: [one, two] } = dump(db);
  assert.deepEqual([shared.gross_added_units, shared.corrected_units, one.lifetime_units, two.lifetime_units], [112, 2, 103, 7]);
  for (const conflict of CONFLICTS) for (const group_id of ['g-2', 'g-9', '']) refused(db, () => insert(db, 'ledger', add(5, { group_id }), conflict), /GROUP_MEMBERSHIP_INVALID/);
  db.exec("DELETE FROM group_counters WHERE group_id = 'g-1'");
  refused(db, () => insert(db, 'ledger', add(5)), /GROUP_COUNTER_MISSING/);
});

test('who has left counts no more for the group, but can still take off what they counted', () => {
  const db = open();
  insert(db, 'ledger', add(1, { account_id: 'acct-2', units: 7 }));
  db.exec("DELETE FROM group_members WHERE group_id = 'g-1' AND account_id = 'acct-2'");
  assert.deepEqual(counter(db), [7, 0, 1000]);
  refused(db, () => insert(db, 'ledger', add(2, { account_id: 'acct-2' })), /GROUP_MEMBERSHIP_INVALID/);
  insert(db, 'ledger', correct(3, { account_id: 'acct-2', units: -7 }));
  assert.deepEqual(counter(db), [0, 0, 1000]);
});

test('a repeat of a stored count is told so, also after the person has left', () => {
  const db = open();
  insert(db, 'ledger', add(1, { account_id: 'acct-2' }));
  insert(db, 'operation_keys', { account_id: 'acct-2', op_id: 'op-1', payload_hash: 'h', submission_id: 1, accepted_at: 1000, attributed_local_date: '2027-01-31', attributed_month: '2027-01', late_attribution: 0, expires_at: 2000, public_id: id(1) });
  db.exec("DELETE FROM group_members WHERE account_id = 'acct-2' AND group_id = 'g-1'");
  // Were it told that it is no member, the app would offer to add the same count once more.
  refused(db, () => insert(db, 'ledger', add(1, { account_id: 'acct-2', public_id: id(2), accepted_at: 1200 })), /LEDGER_LIVE_DUPLICATE/);
});

test('when an account is deleted it leaves its groups at once, and they keep what it counted', () => {
  const db = open();
  insert(db, 'ledger', add(1, { units: 5 }));
  insert(db, 'ledger', add(2, { account_id: 'acct-2', units: 7 }));
  insert(db, 'ledger', correct(3, { account_id: 'acct-2', units: -3, corrected_submission_id: 2 }));
  insert(db, 'ledger', add(4, { account_id: 'acct-2', units: 9, group_id: null }));
  refused(db, DELETING('acct-2'), /GROUP_NEEDS_OWNER/); // of g-2
  insert(db, 'group_members', member('g-2', 'acct-1', { role: 'OWNER' }));
  db.exec(DELETING('acct-2'));
  assert.deepEqual([accounts(db), accounts(db, 'g-2')], [['acct-1'], ['acct-1']]);
  refused(db, () => insert(db, 'group_members', member('g-1', 'acct-2')), /ACCOUNT_DELETING/);
  refused(db, () => insert(db, 'ledger', add(5, { account_id: 'acct-2' })), /ACCOUNT_DELETING/); // not that it is no member
  db.exec("UPDATE accounts SET entry_stored = 1 WHERE id = 'acct-2'");
  const seen = [4, 3, 2].map((row) => { db.exec(`DELETE FROM ledger WHERE id = ${row}`); return counter(db); });
  assert.deepEqual(seen, [[9, 0, 1000], [9, -3, 1000], [9, 4, 1000]]);
  assert.deepEqual(counter(db, 'g-2'), [0, 0, null]);
});

test('a row can’t leave a group whose counter is missing', () => {
  const db = open();
  insert(db, 'ledger', add(1, { account_id: 'acct-2' }));
  insert(db, 'group_members', member('g-2', 'acct-1', { role: 'OWNER' }));
  db.exec(DELETING('acct-2'));
  db.exec("UPDATE accounts SET entry_stored = 1 WHERE id = 'acct-2'; DELETE FROM group_counters WHERE group_id = 'g-1'");
  refused(db, 'DELETE FROM ledger WHERE id = 1', /GROUP_COUNTER_MISSING/);
});

test('once a group is being deleted, its members and links are gone, and it is never taken back', () => {
  const db = open();
  insert(db, 'group_invitations', LINK);
  insert(db, 'group_invitations', { ...LINK, token_hash: 'b'.repeat(64), group_id: 'g-2' });
  insert(db, 'ledger', add(1, { units: 5 }));
  for (const half of ["state = 'DELETING'", "state = 'DELETING', deletion_month = '2027-02-03'", "deletion_month = '2027-02'", 'entry_stored = 1', "state = 'NEW'"]) refused(db, `UPDATE groups SET ${half} WHERE id = 'g-1'`, /constraint failed|GROUP_DELETING/);
  db.exec(CLOSING);
  refused(db, "UPDATE groups SET state = 'ACTIVE', deletion_month = NULL WHERE id = 'g-1'", /GROUP_DELETING/);
  assert.deepEqual([accounts(db), accounts(db, 'g-2'), rows(db, 'SELECT group_id FROM group_invitations')], [[], ['acct-2'], [{ group_id: 'g-2' }]]);
  refused(db, () => insert(db, 'group_members', { ...MEMBER, role: 'OWNER' }), /GROUP_NOT_ACTIVE/);
  refused(db, () => insert(db, 'group_invitations', LINK), /GROUP_NOT_ACTIVE/);
  refused(db, () => insert(db, 'ledger', add(2)), /GROUP_MEMBERSHIP_INVALID/);
  db.exec("UPDATE groups SET entry_stored = 1 WHERE id = 'g-1'");
  for (const back of ["state = 'ACTIVE', deletion_month = NULL, entry_stored = 0", "state = 'NEW', deletion_month = NULL, entry_stored = 0", "deletion_month = '2027-03'", 'entry_stored = 0']) refused(db, `UPDATE groups SET ${back} WHERE id = 'g-1'`, /GROUP_DELETING/);
  insert(db, 'ledger', correct(3, { units: -1 })); // a person can always take off what they counted
  assert.deepEqual(counter(db), [4, 0, 1000]);
});

test('a group is not removed, and no count is taken out of one, before the rules for deleting a group (#134, PR 6)', () => {
  const db = open();
  insert(db, 'ledger', add(1));
  refused(db, "UPDATE ledger SET group_id = NULL", /LEDGER_APPEND_ONLY/);
  db.exec(CLOSING);
  db.exec("UPDATE groups SET entry_stored = 1 WHERE id = 'g-1'");
  refused(db, "DELETE FROM groups WHERE id = 'g-1'", /GROUP_NOT_READY/);
});
