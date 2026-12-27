// Tests for the UX prototype's simulated behaviour (design/prototype). These are NOT product tests:
// they only check that the prototype shows the counting, correction and group rules correctly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

const dir = new URL('../../design/prototype/', import.meta.url);
const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL('model.js', dir), 'utf8'), ctx);
const M = ctx.Model;
const fresh = (o) => M.createState(o);
const send = (s) => { M.closeBatch(s); M.sync(s); };

test('a tap is pending, and totals change only when the simulated server accepts it', () => {
  const s = fresh(); const { lifetime } = s; const today = M.today(s);
  M.tap(s); M.tap(s);
  assert.equal(M.pendingUnits(s), 2);
  assert.equal(s.lifetime, lifetime);
  send(s);
  assert.equal(M.pendingUnits(s), 0);
  assert.equal(s.lifetime, lifetime + 2);
  assert.equal(M.today(s), today + 2);
});

test('syncing again never counts an accepted submission twice', () => {
  const s = fresh(); const before = s.lifetime;
  M.tap(s); send(s); M.sync(s); M.sync(s);
  assert.equal(s.lifetime, before + 1);
});

test('the public total never moves in response to a save or a correction', () => {
  const s = fresh(); const pub = s.publicTotal;
  M.tap(s); send(s); M.correct(s, s.entries[0].id, 1);
  assert.equal(s.publicTotal, pub);
});

test('offline submissions are held, then sent once', () => {
  const s = fresh(); const before = s.lifetime;
  s.online = false; M.tap(s); send(s);
  assert.equal(M.pendingUnits(s), 1);
  assert.equal(s.lifetime, before);
  s.online = true; M.sync(s);
  assert.equal(s.lifetime, before + 1);
});

test('a tap can be removed only before it is sent', () => {
  const s = fresh();
  M.tap(s); M.tap(s);
  assert.equal(M.removeTap(s), true);
  assert.equal(M.pendingUnits(s), 1);
  send(s);
  assert.equal(M.removeTap(s), false);
});

test('manual entry rejects bad values and ignores a double submit', () => {
  const s = fresh();
  for (const bad of ['', '0', '-3', '2.5', 'abc', String(M.MAX_PER_ENTRY + 1)]) assert.equal(M.addManual(s, bad, 'k' + bad).ok, false, bad);
  assert.equal(M.pendingUnits(s), 0);
  assert.equal(M.addManual(s, '33', 'form-1').ok, true);
  M.addManual(s, '33', 'form-1');
  assert.equal(M.pendingUnits(s), 33);
});

test('a correction cannot exceed what remains, and needs a connection', () => {
  const s = fresh(); const e = s.entries[0]; const { units } = e; const life = s.lifetime;
  assert.equal(M.correct(s, e.id, units + 1).ok, false);
  assert.equal(M.correct(s, e.id, 0).ok, false);
  s.online = false; assert.equal(M.correct(s, e.id, 1).ok, false); s.online = true;
  assert.equal(M.correct(s, e.id, units).ok, true);
  assert.equal(M.correct(s, e.id, 1).ok, false);
  assert.equal(s.lifetime, life - units);
});

test('a group submission needs the visibility notice and counts once for person and group', () => {
  const s = fresh(); const g = s.groups[0]; g.noticeAcknowledged = false;
  assert.equal(M.selectGroup(s, g.id), false);
  g.noticeAcknowledged = true;
  assert.equal(M.selectGroup(s, g.id), true);
  const life = s.lifetime, total = g.total;
  M.tap(s); send(s);
  assert.equal(s.lifetime, life + 1);
  assert.equal(g.total, total + 1);
});

test('a lost membership is rejected, then can be sent once as personal only', () => {
  const s = fresh(); const g = s.groups[0]; const life = s.lifetime;
  M.selectGroup(s, g.id); s.online = false; M.tap(s); M.closeBatch(s);
  g.member = false; s.online = true; M.sync(s);
  const op = s.queue.find((o) => o.status === 'rejected');
  assert.ok(op);
  assert.equal(s.lifetime, life);
  M.resubmitPersonal(s, op.id); M.resubmitPersonal(s, op.id); M.sync(s);
  assert.equal(s.lifetime, life + 1);
});

test('a limit holds the submission as waiting, not lost and not counted', () => {
  const s = fresh(); const life = s.lifetime;
  s.serverMode = 'limit'; M.tap(s); send(s);
  assert.equal(s.queue[0].status, 'waiting');
  assert.equal(s.lifetime, life);
  s.serverMode = 'accept'; M.sync(s);
  assert.equal(s.lifetime, life + 1);
});

test('a sole owner cannot leave a group or delete the account', () => {
  const s = fresh(); const g = s.groups.find((x) => x.role === 'owner' && x.owners === 1);
  assert.equal(M.leaveGroup(s, g.id), false);
  assert.ok(M.deletionBlockers(s).some((x) => x.id === g.id));
  g.owners = 2;
  assert.equal(M.leaveGroup(s, g.id), true);
  assert.equal(M.deletionBlockers(s).length, 0);
});

test('the prototype loads nothing external, stores nothing and contains no religious text', () => {
  for (const f of readdirSync(dir)) {
    const text = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(text, /https?:\/\/|fetch\(|XMLHttpRequest|WebSocket|localStorage|indexedDB/, f);
    assert.doesNotMatch(text, /[\u0600-\u06FF\uFDFA]|allahumma|sallallahu/i, f);
    assert.doesNotMatch(text, /leaderboard|streak|ranking/i, f);
  }
});

const g2 = (s) => M.groupById(s, 'g2');

test('after removal from the selected group, new counts are personal and the old batch is not', () => {
  const s = fresh(); M.selectGroup(s, 'g1'); s.online = false; M.tap(s);
  M.loseMembership(s, 'g1');
  assert.equal(s.selectedGroup, null);
  M.tap(s);
  assert.deepEqual(Array.from(s.queue, (o) => [o.groupId, o.units]), [['g1', 1], [null, 1]]);
});

test('owners cannot be double-counted, and removing a co-owner lowers the owner count', () => {
  const s = fresh(); const m = 'Demo Member C';
  M.makeOwner(s, 'g2', m); M.makeOwner(s, 'g2', m);
  assert.equal(g2(s).owners, 2);
  M.removeMember(s, 'g2', m);
  assert.equal(g2(s).owners, 1);
  assert.equal(M.leaveGroup(s, 'g2'), false);
});

test('a deleted group loses its attribution and says why a waiting count was not counted', () => {
  const s = fresh(); M.selectGroup(s, 'g2'); s.online = false; M.tap(s);
  M.deleteGroup(s, 'g2');
  assert.ok(s.entries.every((e) => e.groupId !== 'g2'));
  s.online = true; M.closeBatch(s); M.sync(s);
  assert.equal(s.queue[0].reason, 'deleted');
  assert.equal(M.rejectedUnits(s), 1);
  assert.equal(M.pendingUnits(s), 0);
});

test('changing group starts a new batch, and leaving a group deselects it', () => {
  const s = fresh();
  M.tap(s); M.selectGroup(s, 'g1'); M.tap(s);
  assert.equal(s.queue.length, 2);
  M.leaveGroup(s, 'g1');
  assert.equal(s.selectedGroup, null);
});

test('a tap batch never exceeds the per-entry maximum', () => {
  const s = fresh();
  for (let i = 0; i < M.MAX_PER_ENTRY + 1; i++) M.tap(s);
  assert.deepEqual(Array.from(s.queue, (o) => o.units), [M.MAX_PER_ENTRY, 1]);
});

test('correcting a group entry lowers the group total', () => {
  const s = fresh(); const before = M.groupById(s, 'g1').total;
  M.correct(s, 'e1', 10);
  assert.equal(M.groupById(s, 'g1').total, before - 10);
});

test('a new account starts empty', () => {
  const s = M.emptyState();
  assert.equal(s.lifetime, 0); assert.equal(M.today(s), 0); assert.equal(s.groups.length, 0);
});
