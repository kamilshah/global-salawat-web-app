// Synthetic data only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseInstant, parseSubmission, readText, validateSubmission } from '../../src/submissions/request.mjs';
import { TEST_VALUES as CONFIG } from './lib/config.mjs';

const OP = '00000000-0000-4000-8000-00000000000a';
const BODY = { op_id: OP, units: 3, source: 'TAP', claimed_occurred_at: '2027-01-31T10:00:00Z', sent_at: '2027-01-31T10:01:00Z' };
const parse = (change = {}) => parseSubmission(JSON.stringify({ ...BODY, ...change }));
const hash = async (change) => (await parse(change)).payloadHash;
const INVALID = { code: 'VALIDATION_FAILED' };

test('a valid submission is read into plain values', async () => {
  const { payloadHash, ...parsed } = await parse();
  assert.match(payloadHash, /^sha256-1:[0-9a-f]{64}$/);
  assert.equal(parsed.opId, OP);
  assert.deepEqual(validateSubmission(parsed, CONFIG), { units: 3, source: 'TAP', groupId: null, claimedAt: Date.UTC(2027, 0, 31, 10), sentAt: Date.UTC(2027, 0, 31, 10, 1) });
});

test('the hash covers every field that makes an op, and only those', async () => {
  const base = await hash();
  for (const change of [{ op_id: OP.replace('a', 'b') }, { units: 4 }, { source: 'MANUAL' }, { group_id: OP }, { claimed_occurred_at: '2027-01-31T10:00:00.001Z' }]) {
    assert.notEqual(await hash(change), base, JSON.stringify(change));
  }
  for (const same of [
    { sent_at: '2027-02-01T10:00:00Z' }, { sent_at: undefined }, { group_id: null }, { op_id: OP.toUpperCase() },
    { claimed_occurred_at: '2027-01-31T10:00:00.000Z' }, { claimed_occurred_at: '2027-01-31T12:30:00+02:30' }, { claimed_occurred_at: '2027-01-31t10:00:00z' },
  ]) assert.equal(await hash(same), base, JSON.stringify(same));
  const reordered = JSON.stringify(Object.fromEntries(Object.entries(BODY).reverse()));
  assert.equal((await parseSubmission(reordered)).payloadHash, base);
});

test('the hash format is fixed, so keys stored by an older version still match', async () => {
  assert.equal(await hash(), 'sha256-1:3ed5b93eb9596b0cb0395a5274ad4d2a523713cd7a406fad42fc305e73263e0a');
});

test('a body that cannot be read or hashed is a validation error', async () => {
  for (const text of ['', '{', 'null', '[]', '"x"', '3']) await assert.rejects(parseSubmission(text), INVALID, text);
  for (const change of [
    { op_id: undefined }, { op_id: 'x' }, { op_id: 1 }, { op_id: `${OP}0` }, { units: undefined }, { units: '3' }, { units: null }, { units: [3] },
    { source: undefined }, { source: 1 }, { group_id: 1 }, { claimed_occurred_at: undefined }, { claimed_occurred_at: 'yesterday' }, { claimed_occurred_at: 5 },
  ]) await assert.rejects(parse(change), INVALID, JSON.stringify(change));
  await assert.rejects(parseSubmission(JSON.stringify(BODY).replace(':3', ':1e999')), INVALID);
});

test('fields are checked after the hash: units, source, group, sent time and unknown names', async () => {
  const check = async (change) => validateSubmission(await parse(change), CONFIG);
  for (const units of [1, CONFIG.MAX_UNITS_PER_OP]) assert.equal((await check({ units })).units, units);
  for (const units of [0, -1, 1.5, CONFIG.MAX_UNITS_PER_OP + 1, 1e300]) await assert.rejects(check({ units }), INVALID, String(units));
  for (const source of ['TAP', 'MANUAL']) assert.equal((await check({ source })).source, source);
  assert.equal((await check({ group_id: OP })).groupId, OP);
  for (const bad of [{ source: 'tap' }, { source: 'MIXED' }, { sent_at: undefined }, { sent_at: 'x' }, { sent_at: 5 }, { kind: 'CORRECTION' }, { account_id: 'acct-2' }, { accepted_at: 1 }]) {
    await assert.rejects(check(bad), INVALID, JSON.stringify(bad));
  }
});

test('instants: real dates and times only, digits beyond milliseconds dropped', () => {
  assert.equal(parseInstant('2028-02-29T23:59:59.1239Z'), Date.UTC(2028, 1, 29, 23, 59, 59, 123));
  assert.equal(parseInstant('2027-01-01T00:00:00.5-01:00'), Date.UTC(2027, 0, 1, 1, 0, 0, 500));
  for (const bad of [
    '2027-02-29T00:00:00Z', '2027-13-01T00:00:00Z', '2027-01-01T24:00:00Z', '2027-01-01T00:60:00Z', '2027-01-01T00:00:60Z', '2027-01-01T00:00:00',
    '2027-01-01 00:00:00Z', '2027-01-01', '2027-01-01T00:00:00+24:00', '2027-01-01T00:00:00+01:60', '2027-01-01T00:00:00.Z', ' 2027-01-01T00:00:00Z',
    '2027-01-01T00:00:00Z\n', '2027-01-01T00:00:00.1234567890Z', null, 5,
  ]) assert.equal(parseInstant(bad), null, String(bad));
});

test('the body is read up to the size limit, whatever length the client declares', async () => {
  const request = (body, headers) => new Request('https://example.com/', { method: 'POST', body, headers });
  assert.equal(await readText(request('é'.repeat(5)), 10), 'é'.repeat(5));
  await assert.rejects(readText(request('é'.repeat(5)), 9), INVALID);
  await assert.rejects(readText(request(new Uint8Array([0xff])), 9), INVALID);
  assert.equal(await readText(new Request('https://example.com/', { method: 'POST' }), 9), '');
  const dropped = new ReadableStream({ pull(c) { c.error(new Error('connection lost')); } });
  await assert.rejects(readText(new Request('https://example.com/', { method: 'POST', body: dropped, duplex: 'half' }), 9), INVALID);
  let pulled = 0;
  const endless = new ReadableStream({ pull(c) { pulled += 1; c.enqueue(new Uint8Array(10)); } });
  await assert.rejects(readText(new Request('https://example.com/', { method: 'POST', body: endless, duplex: 'half' }), 25), INVALID);
  assert.ok(pulled < 10, `read ${pulled} chunks`);
});
