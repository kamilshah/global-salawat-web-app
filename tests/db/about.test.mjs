// What the database itself guarantees about the words of a group (#145). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { insert, open } from './lib/database.mjs';

function group() {
  const db = open();
  db.exec("UPDATE accounts SET display_name = 'Name of ' || id");
  insert(db, 'groups', { id: 'g-1', name: 'Test group', created_day: '2027-01-01' });
  insert(db, 'group_members', { group_id: 'g-1', account_id: 'acct-1', ref: 'r'.repeat(32), role: 'OWNER', may_invite: 1, joined_day: '2027-01-01', words_version: 'v1' });
  db.exec("UPDATE groups SET state = 'ACTIVE' WHERE id = 'g-1'");
  return db;
}
const about = (db) => db.prepare("SELECT about FROM groups WHERE id = 'g-1'").get().about;
const set = (db, words) => db.prepare("UPDATE groups SET about = ? WHERE id = 'g-1'").run(words);

test('the database keeps up to 500 characters, or none', () => {
  const db = group();
  assert.equal(about(db), null);
  set(db, '𝔸'.repeat(500));
  assert.throws(() => set(db, '𝔸'.repeat(501)), /CHECK/);
  assert.throws(() => set(db, ''), /CHECK/);
  set(db, null);
});

test('a deletion empties them in its first step, and nothing fills them again', () => {
  const db = group();
  set(db, 'Made-up words');
  db.exec("UPDATE groups SET state = 'DELETING', deletion_month = '2027-02' WHERE id = 'g-1'");
  assert.equal(about(db), null);
  assert.throws(() => set(db, 'Again'), /GROUP_NOT_ACTIVE/);
});
