// What the database itself guarantees about reports (#165 part 5). Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { group, insert, open } from './lib/database.mjs';

const REPORT = { id: 'a'.repeat(32), day: '2027-01-31', subject: 'MEMBER', reason: 'ABUSE', reporter_id: 'acct-1', group_id: 'g-1', reported_id: 'acct-2', words: 'Made-up words', group_name: 'Test group', group_about: 'For tests', reported_name: 'Name' };
const KEPT = { id: REPORT.id, day: REPORT.day, subject: 'MEMBER', reason: 'ABUSE' };
function reported(more = {}) {
  const db = open();
  group(db, 'g-1');
  group(db, 'g-2');
  insert(db, 'reports', { ...REPORT, ...more });
  return db;
}
/** What is left of the report, without what is empty. */
const left = (db) => Object.fromEntries(Object.entries(db.prepare('SELECT * FROM reports').get()).filter(([, v]) => v !== null));
const deleting = (db, table, id) => db.exec(`UPDATE ${table} SET state = 'DELETING', ${table === 'accounts' ? "deletion_reason = 'USER', " : ''}deletion_month = '2027-02' WHERE id = '${id}'`);

test('a report holds only what it may', () => {
  for (const wrong of [{ id: 'short' }, { day: '2027-02-31' }, { subject: 'OTHER', reported_id: null }, { reason: '' }, { reason: 'x'.repeat(21) }, { words: '' }, { words: 'x'.repeat(501) }, { subject: 'GROUP' }]) assert.throws(() => reported(wrong), /CHECK/, JSON.stringify(wrong));
  for (const wrong of [{ reporter_id: 'nobody' }, { reported_id: 'nobody' }, { group_id: 'none' }]) assert.throws(() => reported(wrong), /FOREIGN KEY/, JSON.stringify(wrong));
  assert.deepEqual(left(reported({ words: '𝔸'.repeat(500) })), { ...REPORT, words: '𝔸'.repeat(500) });
});

test('a report never says something else, and can only lose something', () => {
  const other = { id: 'b'.repeat(32), day: '2027-02-01', subject: 'SAFETY', reason: 'OTHER', reporter_id: 'acct-2', group_id: 'g-2', reported_id: 'acct-1', words: 'Other', group_name: 'Other', group_about: 'Other', reported_name: 'Other' };
  for (const [name, value] of Object.entries(other)) {
    const db = reported();
    assert.throws(() => db.prepare(`UPDATE reports SET ${name} = ?`).run(value), /REPORT_FIXED/, name);
    if (name in KEPT) continue;
    db.exec(`UPDATE reports SET ${name} = NULL`);
    assert.throws(() => db.prepare(`UPDATE reports SET ${name} = ?`).run(REPORT[name]), /REPORT_FIXED/, `${name} again`);
  }
});

test('each deletion takes what is about it, in its first step, and nothing of other reports', () => {
  const { reporter_id, reported_id, group_id, group_name, group_about, reported_name } = REPORT;
  const cases = [
    ['accounts', reporter_id, { ...KEPT, reported_id, group_id, group_name, group_about, reported_name }],
    ['accounts', reported_id, { ...KEPT, reporter_id, group_id, group_name, group_about }],
    ['groups', group_id, { ...KEPT, reporter_id, reported_id }],
  ];
  for (const [table, id, expected] of cases) {
    const db = reported();
    deleting(db, table, id);
    assert.deepEqual(left(db), expected, id);
  }
  const db = reported({ subject: 'SAFETY', reported_id: null, reported_name: null });
  const before = left(db);
  deleting(db, 'groups', 'g-2');
  deleting(db, 'accounts', 'acct-2');
  assert.deepEqual(left(db), before);
});
