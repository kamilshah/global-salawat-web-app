// Local SQLite (node:sqlite), not Cloudflare D1. Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ADD, CONFLICTS, CORRECTION, KEY, dump, insert, open } from './lib/database.mjs';

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ROW = { ...ADD, public_id: id(1) };
const OWN_KEY = { ...KEY, public_id: id(1) };

/** The insert is refused for the given reason and changes nothing, with every conflict clause. */
function refused(setUp, table, row, reason) {
  for (const conflict of CONFLICTS) {
    const db = open();
    setUp(db);
    const before = dump(db);
    assert.throws(() => insert(db, table, row, conflict), reason, conflict);
    assert.deepEqual(dump(db), before, conflict);
  }
}
const accepted = (db) => { insert(db, 'ledger', ROW); insert(db, 'operation_keys', OWN_KEY); };

test('a ledger row and its key store the same opaque id, and the counters still move', () => {
  const db = open();
  accepted(db);
  insert(db, 'ledger', { ...CORRECTION, public_id: id(2) });
  assert.deepEqual(dump(db).ledger.map((r) => r.public_id), [id(1), id(2)]);
  assert.equal(dump(db).operation_keys[0].public_id, id(1));
  assert.equal(dump(db).account_counters[0].lifetime_units, 2);
});

test('a ledger row without a random version 4 id is refused', () => {
  const bad = [undefined, null, '', '1', 1, 'x'.repeat(36), id(2).replace('-4', '-7'), id(2).replace('-8', '-c'), `${id(2)}0`, id(2).replace('0', 'A'), id(2).replace('0', 'g')];
  for (const public_id of bad) {
    const row = { ...ADD, public_id };
    if (public_id === undefined) delete row.public_id;
    refused(() => {}, 'ledger', row, /PUBLIC_ID_INVALID/);
  }
});

test('a reused opaque id is refused on the ledger, also from another account', () => {
  refused(accepted, 'ledger', { ...ROW, op_id: 'op-3' }, /PUBLIC_ID_REUSED/);
  refused(accepted, 'ledger', { ...ROW, op_id: 'op-3', account_id: 'acct-2' }, /PUBLIC_ID_REUSED/);
});

test('a key must point at its own ledger row', () => {
  const two = (db) => { insert(db, 'ledger', ROW); insert(db, 'ledger', { ...ADD, account_id: 'acct-2', op_id: 'op-2', public_id: id(2) }); };
  for (const change of [{ public_id: id(2) }, { public_id: null }, { submission_id: 2 }, { op_id: 'op-3' }, { account_id: 'acct-2' }, { accepted_at: 999 }]) {
    refused(two, 'operation_keys', { ...OWN_KEY, ...change }, /KEY_WITHOUT_LEDGER_ROW/);
  }
});

test('a stored key cannot be replaced by a second insert, so a live key cannot be swapped for an expired one', () => {
  refused(accepted, 'operation_keys', { ...OWN_KEY, expires_at: OWN_KEY.accepted_at + 1 }, /KEY_EXISTS/);
  refused(accepted, 'operation_keys', { ...OWN_KEY, payload_hash: 'other' }, /KEY_EXISTS/);
});

test('the opaque ids are unique in both tables without the triggers too', () => {
  const db = open();
  db.exec('DROP TRIGGER ledger_public_id; DROP TRIGGER operation_keys_own_row');
  accepted(db);
  assert.throws(() => insert(db, 'ledger', { ...ROW, op_id: 'op-3' }), /UNIQUE constraint failed: ledger.public_id/);
  assert.throws(() => insert(db, 'operation_keys', { ...OWN_KEY, op_id: 'op-3' }), /UNIQUE constraint failed: operation_keys.public_id/);
});
