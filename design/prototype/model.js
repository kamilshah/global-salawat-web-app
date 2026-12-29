// Simulated behaviour for the UX prototype only. Nothing here is product code, persists,
// talks to a server, or proves counting integrity. All data is made up.
(function (root) {
  'use strict';
  const MAX_PER_ENTRY = 1000; // synthetic placeholder; the real limit is [TBD]
  // Public groups are a proposal. The Owner set the daily maximum; how many people a total needs, and its steps, are placeholders [TBD].
  const DAILY_MAX = 10000, FEWEST_PEOPLE = 5, STEP = 100;

  function publicGroup(id, name, about, people, total, members, others) {
    return { id, name, about, people, total, members, others, public: true, approved: true, role: 'member', member: false, canInvite: false, owners: 1, noticeAcknowledged: true, anonymous: [] };
  }
  /** What anybody signed in sees of a public group's total: nothing until enough people, then rounded down to a step. */
  const figure = (g) => (g.people < FEWEST_PEOPLE ? null : Math.floor(g.total / STEP) * STEP);
  const listed = (s) => s.groups.filter((g) => g.public && g.approved && !g.member && !g.deleted).sort((a, b) => a.name.localeCompare(b.name));
  function joinPublic(s, id) {
    const g = groupById(s, id);
    if (!g || !g.public || !g.approved || g.member || g.deleted) return false;
    Object.assign(g, { member: true, role: 'member', noticeAcknowledged: true });
    g.people += 1;
    return true;
  }
  const countedOn = (s, id, day) => s.entries.filter((e) => e.groupId === id && e.day === day).reduce((n, e) => n + e.units, 0);
  /** Only in a public group, and not for its owners. */
  const overDailyMax = (s, g, op) => g.public && g.role !== 'owner' && countedOn(s, g.id, op.day) + op.units > (s.dailyMax || DAILY_MAX);
  function addAnonymous(s, id, value) {
    const g = groupById(s, id), text = String(value).trim();
    if (!g || !g.public || g.role !== 'owner' || !/^\d+$/.test(text) || Number(text) < 1 || Number(text) > MAX_PER_ENTRY) return false;
    g.anonymous.push({ day: s.todayDay, units: Number(text) });
    g.total += Number(text);
    return true;
  }
  function takeAnonymous(s, id, index) {
    const g = groupById(s, id), line = g && g.anonymous && g.anonymous[index];
    if (!line || g.role !== 'owner') return false;
    g.anonymous.splice(index, 1);
    g.total -= line.units;
    return true;
  }

  function createState(overrides) {
    const entry = (id, day, time, units, groupId) => ({ id, day, time, units, groupId: groupId || null, late: false });
    return Object.assign({
      online: true,
      serverMode: 'accept', // or 'limit'
      todayDay: 16,
      lifetime: 4210,
      publicTotal: 1250000,
      selectedGroup: null,
      seq: 100,
      keys: {},
      queue: [],
      entries: [
        entry('e1', 16, '07:42', 100, 'g1'), entry('e2', 16, '06:10', 33, null),
        entry('e3', 15, '21:05', 200, 'g1'), entry('e4', 14, '13:30', 100, null),
        entry('e5', 12, '08:15', 300, 'g2'), entry('e6', 9, '19:00', 100, null)
      ],
      groups: [
        { id: 'g1', name: 'Demo Family Circle', role: 'member', member: true, canInvite: false, owners: 1, total: 12400, noticeAcknowledged: true,
          members: ['Demo Member A (owner)', 'Demo Member B', 'You'], others: [{ who: 'Demo Member A', day: 16, units: 500 }, { who: 'Demo Member B', day: 15, units: 100 }] },
        { id: 'g2', name: 'Demo Study Group', role: 'owner', member: true, canInvite: true, owners: 1, total: 2300, noticeAcknowledged: true,
          members: ['Demo Member C', 'Demo Member D', 'You (owner)'], others: [{ who: 'Demo Member C', day: 13, units: 250 }] },
        publicGroup('g3', 'Demo Open Recitation', 'A made-up group that anyone signed in can join.', 38, 45250, ['Demo Member F (owner)', 'Demo Member G'], [{ who: 'Demo Member G', day: 16, units: 300 }]),
        publicGroup('g4', 'Demo Small Circle', 'A made-up group with very few people.', 2, 70, ['Demo Member F (owner)', 'Demo Member K'], []),
        Object.assign(publicGroup('g5', 'Demo Community Reading', 'A made-up group that you own.', 6, 14250, ['Demo Member H', 'Demo Member J', 'You (owner)'],
          [{ who: 'Demo Member J', day: 16, units: 9000 }, { who: 'Demo Member H', day: 15, units: 250 }]), { role: 'owner', member: true, canInvite: true, owners: 2, coOwners: ['Demo Member H'] })
      ]
    }, overrides || {});
  }

  const today = (s) => s.entries.filter((e) => e.day === s.todayDay).reduce((n, e) => n + e.units, 0);
  const pendingUnits = (s) => s.queue.filter((o) => o.status !== 'rejected').reduce((n, o) => n + o.units, 0);
  const groupById = (s, id) => s.groups.find((g) => g.id === id);
  const newOp = (s, units, groupId, source, open) => {
    const op = { id: 'op' + (++s.seq), units, groupId, source, open, status: 'queued', day: s.todayDay };
    s.queue.push(op);
    return op;
  };
  const openBatch = (s) => s.queue.filter((o) => o.open).pop();
  const draftUnits = (s) => s.queue.filter((o) => o.open).reduce((n, o) => n + o.units, 0);

  // A count stays on the device, as an open draft for its day, until the person submits it.
  function draftFor(s, units, source) {
    let op = openBatch(s);
    if (!op || op.day !== s.todayDay || op.units + units > MAX_PER_ENTRY) op = newOp(s, 0, null, source, true);
    op.units += units;
  }
  const tap = (s) => draftFor(s, 1, 'tap');
  function removeTap(s) {
    const op = openBatch(s);
    if (!op) return false;
    op.units -= 1;
    if (op.units === 0) s.queue.splice(s.queue.indexOf(op), 1);
    return true;
  }
  // The group chosen at this moment applies to everything being submitted.
  function submit(s) {
    let units = 0;
    for (const op of s.queue.filter((o) => o.open)) { op.open = false; op.groupId = s.selectedGroup; units += op.units; }
    return units;
  }

  function addManual(s, value, formKey) {
    const text = String(value).trim();
    if (!/^\d+$/.test(text) || Number(text) < 1) return { ok: false, error: 'Enter a whole number, 1 or more.' };
    if (Number(text) > MAX_PER_ENTRY) return { ok: false, error: 'That is more than one entry can hold (demo limit ' + MAX_PER_ENTRY + ').' };
    if (s.keys[formKey]) return { ok: true, duplicate: true };
    s.keys[formKey] = true;
    // A typed number is deliberate, so it is submitted at once; only taps wait on the device.
    newOp(s, Number(text), s.selectedGroup, 'manual', false);
    return { ok: true };
  }

  // One pass of the pretend server over everything submitted and not yet accepted.
  function sync(s) {
    if (!s.online) return [];
    const saved = [];
    for (const op of s.queue.slice()) {
      if (op.open || op.status === 'rejected') continue;
      if (s.serverMode === 'limit') { op.status = 'waiting'; continue; }
      const g = op.groupId ? groupById(s, op.groupId) : null;
      if (op.groupId && !(g && g.member)) { op.status = 'rejected'; op.reason = g && g.deleted ? 'deleted' : 'membership'; continue; }
      if (g && overDailyMax(s, g, op)) { op.status = 'rejected'; op.reason = 'daily'; continue; }
      s.queue.splice(s.queue.indexOf(op), 1);
      s.entries.unshift({ id: op.id, day: op.day, time: 'just now', units: op.units, groupId: op.groupId, late: false });
      s.lifetime += op.units;
      if (g) g.total += op.units;
      saved.push(op);
    }
    return saved;
  }

  function correct(s, entryId, units) {
    const e = s.entries.find((x) => x.id === entryId);
    if (!s.online) return { ok: false, error: 'You need to be online to correct an entry.' };
    if (!e || !Number.isInteger(units) || units < 1 || units > e.units) return { ok: false, error: 'Choose a whole number from 1 to ' + (e ? e.units : 0) + '.' };
    e.units -= units;
    s.lifetime -= units;
    const g = e.groupId && groupById(s, e.groupId);
    if (g) g.total -= units;
    return { ok: true };
  }

  function selectGroup(s, id) {
    if (id) {
      const g = groupById(s, id);
      if (!g || !g.member || !g.noticeAcknowledged) return false;
    }
    s.selectedGroup = id || null;
    return true;
  }
  function resubmitPersonal(s, opId) {
    const i = s.queue.findIndex((o) => o.id === opId && o.status === 'rejected');
    if (i < 0) return false;
    const [old] = s.queue.splice(i, 1);
    newOp(s, old.units, null, old.source, false).day = old.day;
    return true;
  }
  function discard(s, opId) { const i = s.queue.findIndex((o) => o.id === opId); if (i >= 0) s.queue.splice(i, 1); }

  const rejectedUnits = (s) => s.queue.filter((o) => o.status === 'rejected').reduce((n, o) => n + o.units, 0);
  const emptyState = () => createState({ lifetime: 0, entries: [], groups: [] });
  function loseMembership(s, id) {
    const g = groupById(s, id);
    g.member = false;
    if (s.selectedGroup === id) selectGroup(s, null);
  }
  function deleteGroup(s, id) {
    loseMembership(s, id);
    groupById(s, id).deleted = true;
    s.entries.forEach((e) => { if (e.groupId === id) e.groupId = null; });
  }
  const coOwners = (g) => g.coOwners || (g.coOwners = []);
  function makeOwner(s, id, who) {
    const g = groupById(s, id);
    if (!coOwners(g).includes(who)) { g.coOwners.push(who); g.owners += 1; }
  }
  function revokeOwner(s, id, who) {
    const g = groupById(s, id), i = coOwners(g).indexOf(who);
    if (i >= 0) { g.coOwners.splice(i, 1); g.owners -= 1; }
  }
  function removeMember(s, id, who) {
    const g = groupById(s, id);
    revokeOwner(s, id, who);
    g.members.splice(g.members.indexOf(who), 1);
  }

  const soleOwner = (g) => g.member && g.role === 'owner' && g.owners === 1;
  function leaveGroup(s, id) {
    const g = groupById(s, id);
    if (!g || !g.member || soleOwner(g)) return false;
    g.member = false;
    if (s.selectedGroup === id) selectGroup(s, null);
    return true;
  }
  const deletionBlockers = (s) => s.groups.filter(soleOwner);

  root.Model = { DAILY_MAX, figure, listed, joinPublic, countedOn, addAnonymous, takeAnonymous, MAX_PER_ENTRY, createState, emptyState, rejectedUnits, loseMembership, deleteGroup, makeOwner, revokeOwner, removeMember, today, pendingUnits, groupById, openBatch, draftUnits, tap, removeTap, submit, addManual, sync, correct, selectGroup, resubmitPersonal, discard, leaveGroup, deletionBlockers };
})(typeof globalThis !== 'undefined' ? globalThis : this);
