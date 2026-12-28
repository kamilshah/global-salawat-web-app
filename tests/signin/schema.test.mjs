// The tables for sign-in (#112). Local SQLite, not Cloudflare D1.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { migrate } from '../../src/db/migrate.mjs';
import { MIGRATIONS, insert, open } from '../db/lib/database.mjs';

const HASH = 'a'.repeat(64);

test('an account from before gets a reference of its own', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, MIGRATIONS.slice(0, 4));
  for (const id of ['a', 'b']) insert(db, 'accounts', { id, zone: 'UTC', created_at: 0 });
  migrate(db, MIGRATIONS);
  const refs = db.prepare('SELECT ref FROM accounts').all().map((r) => r.ref);
  assert.ok(refs.every((ref) => /^[0-9a-f]{32}$/.test(ref)) && refs[0] !== refs[1]);
});

test('one person has one account, and an account one person, one reference and one confirmation', () => {
  const db = open();
  insert(db, 'sign_in_identities', { sub: '1', account_id: 'acct-1' });
  assert.throws(() => insert(db, 'sign_in_identities', { sub: '1', account_id: 'acct-2' }), /UNIQUE/);
  assert.throws(() => insert(db, 'sign_in_identities', { sub: '2', account_id: 'acct-1' }), /UNIQUE/);
  assert.throws(() => insert(db, 'sign_in_identities', { sub: '2', account_id: 'nobody' }), /FOREIGN KEY/);
  insert(db, 'adult_confirmations', { account_id: 'acct-1', confirmed_at: 0, terms_version: 'x' });
  assert.throws(() => insert(db, 'adult_confirmations', { account_id: 'acct-1', confirmed_at: 1, terms_version: 'x' }), /UNIQUE/);
  db.exec("UPDATE accounts SET ref = 'x' WHERE id = 'acct-1'");
  assert.throws(() => db.exec("UPDATE accounts SET ref = 'x' WHERE id = 'acct-2'"), /UNIQUE/);
});

test('a token itself does not fit where its hash belongs, and days are days', () => {
  const db = open();
  const session = { token_hash: HASH, account_id: 'acct-1', created_day: '2027-01-31', renewed_day: '2027-01-31', ends_day: '2028-03-06' };
  insert(db, 'sessions', session);
  for (const wrong of [{ token_hash: 'a'.repeat(43) }, { account_id: 'nobody' }, { renewed_day: '2027-01-31T10:00:00Z' }, { created_day: '2027-02-30' }, { ends_day: '2027-01-31' }]) {
    assert.throws(() => insert(db, 'sessions', { ...session, token_hash: 'b'.repeat(64), ...wrong }), /constraint failed/, JSON.stringify(wrong));
  }
  assert.throws(() => insert(db, 'started_sign_ups', { token_hash: 'a'.repeat(43), sub: '1', ends_at: 0 }), /constraint failed/);
});
