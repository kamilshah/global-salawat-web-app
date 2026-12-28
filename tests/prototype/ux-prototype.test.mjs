// Tests for the UX prototype's simulated behaviour (design/prototype). These are NOT product tests:
// they only check that the prototype shows the counting, correction and group rules correctly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

const dir = new URL('../../design/prototype/', import.meta.url);
const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL('model.js', dir), 'utf8'), ctx);
const M = ctx.Model;
const fresh = (o) => M.createState(o);
const send = (s) => { M.submit(s); M.sync(s); };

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

test('a count stays on the device until the person submits it', () => {
  const s = fresh(); const before = s.lifetime, entries = s.entries.length;
  M.tap(s); M.tap(s);
  M.sync(s);
  assert.equal(M.draftUnits(s), 2);
  assert.equal(s.lifetime, before);
  assert.equal(s.entries.length, entries);
  assert.equal(M.submit(s), 2);
  M.sync(s);
  assert.equal(M.draftUnits(s), 0);
  assert.equal(s.lifetime, before + 2);
  assert.equal(s.entries.length, entries + 1, 'one history entry for one submit');
});

test('an added number is submitted at once, and leaves the tapped count waiting', () => {
  const s = fresh(); const { lifetime } = s; const total = M.groupById(s, 'g1').total;
  M.tap(s); M.selectGroup(s, 'g1'); M.addManual(s, '33', 'f1'); M.sync(s);
  assert.equal(s.lifetime, lifetime + 33);
  assert.equal(M.groupById(s, 'g1').total, total + 33);
  assert.equal(M.draftUnits(s), 1);
});

test('the group chosen at the time of submitting applies to the whole count', () => {
  const s = fresh(); const total = M.groupById(s, 'g1').total;
  M.tap(s); M.selectGroup(s, 'g1'); M.tap(s);
  assert.equal(s.queue.length, 1);
  send(s);
  assert.equal(M.groupById(s, 'g1').total, total + 2);
});

test('counts from different days are submitted as separate entries under their own day', () => {
  const s = fresh(); const entries = s.entries.length;
  M.tap(s); s.todayDay = 17; M.tap(s); send(s);
  assert.equal(s.entries.length, entries + 2);
  assert.equal(M.today(s), 1);
});

test('offline submissions are held, then sent once', () => {
  const s = fresh(); const before = s.lifetime;
  s.online = false; M.tap(s); send(s);
  assert.equal(M.pendingUnits(s), 1);
  assert.equal(s.lifetime, before);
  s.online = true; M.sync(s);
  assert.equal(s.lifetime, before + 1);
});

test('a tap can be removed only before it is submitted', () => {
  const s = fresh();
  M.tap(s); M.tap(s);
  assert.equal(M.removeTap(s), true);
  assert.equal(M.pendingUnits(s), 1);
  M.submit(s);
  assert.equal(M.removeTap(s), false);
  M.sync(s);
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
  M.selectGroup(s, g.id); s.online = false; M.tap(s); M.submit(s);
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

test('the Salawat artwork is the Owner-supplied image, unchanged', () => {
  const sha = (f) => createHash('sha256').update(readFileSync(new URL(f, dir))).digest('hex');
  assert.equal(sha('salawat.jpg'), 'ca85defc1556938c8b60a4f054820f399e8c6bcc1e4394996c74bb7597a9a485');
  assert.equal(sha('salawat-arabic.jpg'), 'a2a95abc5a28f7d8b5bbe88a04536a9d2887baa8612dc894037464dbafd9654c');
});

test('the prototype loads nothing external, stores nothing and types out no religious text', () => {
  for (const f of readdirSync(dir).filter((n) => !n.endsWith('.jpg'))) {
    const text = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(text, /https?:\/\/|fetch\(|XMLHttpRequest|WebSocket|localStorage|indexedDB/, f);
    assert.doesNotMatch(text, /[\u0600-\u06FF\uFDFA]|allahumma|sallallahu/i, f);
    assert.doesNotMatch(text, /leaderboard|streak|ranking/i, f);
  }
});

const g2 = (s) => M.groupById(s, 'g2');

test('after removal from the selected group, new counts are personal and the submitted one is not', () => {
  const s = fresh(); M.selectGroup(s, 'g1'); s.online = false; M.tap(s); M.submit(s);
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
  const s = fresh(); M.selectGroup(s, 'g2'); s.online = false; M.tap(s); M.submit(s);
  M.deleteGroup(s, 'g2');
  assert.ok(s.entries.every((e) => e.groupId !== 'g2'));
  s.online = true; M.sync(s);
  assert.equal(s.queue[0].reason, 'deleted');
  assert.equal(M.rejectedUnits(s), 1);
  assert.equal(M.pendingUnits(s), 0);
});

test('leaving a group deselects it', () => {
  const s = fresh(); M.selectGroup(s, 'g1');
  M.leaveGroup(s, 'g1');
  assert.equal(s.selectedGroup, null);
});

test('a count larger than one entry can hold is split', () => {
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
