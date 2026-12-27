// SYNTHETIC LOCAL SPIKE: local SQLite (node:sqlite), NOT Cloudflare D1. Synthetic ids only.
// Each scenario throws (assert) if its protection is missing, so the mutation test can run it against a mutant.
import assert from 'node:assert/strict';
import { Ledger, LedgerError, Crash } from './ledger.mjs';

// Message copied from the D1 error list (Free plan daily write limit); used only to SIMULATE a refusal locally.
export const QUOTA_MSG = "Your account has exceeded D1's free tier daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue. See https://developers.cloudflare.com/d1/platform/limits/ for more details.";

const A = 'acct-001'; const B = 'acct-002';
const raw = (L, sql, ...p) => L.db.prepare(sql).all(...p).map((r) => ({ ...r }));
const throwsCode = (fn, code) => assert.throws(fn, (e) => e instanceof LedgerError && e.code === code, `expected ${code}`);
const state = (L) => JSON.stringify({ entries: raw(L, 'SELECT * FROM entries'), a: raw(L, 'SELECT * FROM account_totals'), g: raw(L, 'SELECT * FROM global_totals') });
export const mulberry32 = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** env = { open(opts) -> Ledger (faults pre-applied), tmp() -> fresh temp file path } */
export const scenarios = {
  firstSubmit(env) {
    const L = env.open();
    const r = L.submit({ accountId: A, key: 'k-1', units: 7 });
    assert.equal(r.status, 'accepted');
    assert.deepEqual(L.accountTotal(A), { added: 7, corrected: 0, net: 7, entries: 1 });
    assert.deepEqual(L.publicTotal(), { added: 7, corrected: 0, net: 7, entries: 1 });
    assert.ok(L.reconcile().ok);
  },

  duplicateRetryReturnsOriginalAndChangesNothing(env) {
    let t = 1000; const L = env.open({ clock: () => t++ });
    const first = L.submit({ accountId: A, key: 'k-1', units: 5 });
    const before = state(L);
    const m = L.measure(() => L.submit({ accountId: A, key: 'k-1', units: 5 }));
    assert.equal(m.result.status, 'replayed');
    assert.equal(m.result.entryId, first.entryId);
    assert.equal(m.result.createdAt, first.createdAt, 'original result, not a new timestamp');
    assert.equal(m.rowsChanged, 0);
    assert.equal(state(L), before);
    assert.equal(L.entryCount(), 1);
  },

  sameKeyDifferentPayloadIsRejected(env) {
    const L = env.open();
    L.submit({ accountId: A, key: 'k-1', units: 5 });
    const before = state(L);
    throwsCode(() => L.submit({ accountId: A, key: 'k-1', units: 6 }), 'KEY_REUSED_DIFFERENT_PAYLOAD');
    assert.equal(state(L), before);
  },

  distinctKeysAndAccounts(env) {
    const L = env.open();
    assert.equal(L.submit({ accountId: A, key: 'k-1', units: 1 }).status, 'accepted');
    assert.equal(L.submit({ accountId: A, key: 'k-2', units: 2 }).status, 'accepted');
    assert.equal(L.submit({ accountId: B, key: 'k-1', units: 4 }).status, 'accepted', 'a key is scoped to its account');
    assert.deepEqual(L.publicTotal(), { added: 7, corrected: 0, net: 7, entries: 3 });
    assert.equal(L.accountTotal(A).net, 3);
    assert.ok(L.reconcile().ok);
  },

  /** Two connections to one file. A holds the write lock when B submits the same key; B is refused (retryable), then retries. */
  simultaneousSameKeyAcceptedOnce(env) {
    const path = env.tmp();
    const dev1 = env.open({ path }); const dev2 = env.open({ path });
    let nested; const req = { accountId: A, key: 'k-same', units: 3 };
    dev1.hooks = { beforeStatement: (i) => { if (i === 0 && !nested) { try { nested = dev2.submit(req); } catch (e) { nested = e; } } } };
    const r1 = dev1.submit(req);
    dev1.hooks = {};
    const outcomes = [r1];
    if (nested instanceof LedgerError) { assert.equal(nested.code, 'STORAGE_TRANSIENT'); assert.ok(nested.retryable); outcomes.push(dev2.submit(req)); } else outcomes.push(nested);
    assert.deepEqual(outcomes.map((o) => o.status).sort(), ['accepted', 'replayed']);
    assert.equal(outcomes[0].entryId, outcomes[1].entryId);
    assert.equal(dev1.entryCount(), 1);
    assert.deepEqual(dev2.publicTotal(), { added: 3, corrected: 0, net: 3, entries: 1 });
    assert.ok(dev1.reconcile().ok);
    dev1.close(); dev2.close();
  },

  interruptedAfterCommitThenRetryIsSafe(env) {
    const path = env.tmp(); const req = { accountId: A, key: 'k-1', units: 9 };
    const L1 = env.open({ path, hooks: { afterCommit: () => { throw new Crash(); } } });
    assert.throws(() => L1.submit(req), Crash); // committed, response never sent
    L1.close();
    const L2 = env.open({ path }); // "restart"
    assert.equal(L2.entryCount(), 1, 'the commit survived the crash');
    const r = L2.submit(req);
    assert.equal(r.status, 'replayed');
    assert.deepEqual(L2.publicTotal(), { added: 9, corrected: 0, net: 9, entries: 1 });
    assert.ok(L2.reconcile().ok);
    L2.close();
  },

  interruptedBeforeCommitLeavesNothing(env) {
    const path = env.tmp(); const req = { accountId: A, key: 'k-1', units: 9 };
    const L1 = env.open({ path, hooks: { beforeCommit: () => { throw new Crash(); } } });
    assert.throws(() => L1.submit(req), Crash);
    L1.close(); // connection vanishes with the transaction open
    const L2 = env.open({ path });
    assert.equal(L2.entryCount(), 0);
    assert.deepEqual(L2.publicTotal(), { added: 0, corrected: 0, net: 0, entries: 0 });
    assert.equal(L2.submit(req).status, 'accepted');
    assert.ok(L2.reconcile().ok);
    L2.close();
  },

  /** A failure while the aggregate is being updated (injected with a connection-local TEMP trigger) rolls the entry back too. */
  failureDuringAggregateUpdateLeavesNoDrift(env) {
    const L = env.open(); const req = { accountId: A, key: 'k-1', units: 4 };
    L.db.exec("CREATE TEMP TRIGGER inj BEFORE UPDATE ON global_totals BEGIN SELECT RAISE(ABORT, 'injected failure'); END");
    assert.throws(() => L.submit(req), (e) => e instanceof LedgerError && e.retryable);
    assert.equal(L.entryCount(), 0, 'entry must not survive without its aggregate');
    assert.deepEqual(raw(L, 'SELECT * FROM account_totals'), []);
    assert.ok(L.reconcile().ok);
    L.db.exec('DROP TRIGGER temp.inj');
    assert.equal(L.submit(req).status, 'accepted');
    assert.deepEqual(L.publicTotal(), { added: 4, corrected: 0, net: 4, entries: 1 });
    assert.ok(L.reconcile().ok);
  },

  /** Statement 0 (the insert) ran, statement 1 fails: the whole batch must roll back. */
  partialBatchFailureRollsBackEverything(env) {
    const L = env.open({ hooks: { beforeStatement: (i) => { if (i === 1) throw new Error('Network connection lost.'); } } });
    throwsCode(() => L.submit({ accountId: A, key: 'k-1', units: 4 }), 'STORAGE_TRANSIENT');
    assert.equal(L.entryCount(), 0);
    assert.deepEqual(L.publicTotal(), { added: 0, corrected: 0, net: 0, entries: 0 });
    assert.ok(L.reconcile().ok);
  },

  correctionIsLinkedAppendOnlyAndAggregateFollows(env) {
    const L = env.open();
    const add = L.submit({ accountId: A, key: 'k-add', units: 10 });
    const c = L.correct({ accountId: A, key: 'k-c1', targetId: add.entryId, units: 3 });
    assert.equal(c.status, 'accepted');
    const rows = raw(L, 'SELECT id, kind, units, corrects_id FROM entries ORDER BY id');
    assert.deepEqual(rows, [{ id: add.entryId, kind: 'ADD', units: 10, corrects_id: null }, { id: c.entryId, kind: 'CORRECTION', units: -3, corrects_id: add.entryId }]);
    assert.deepEqual(L.accountTotal(A), { added: 10, corrected: 3, net: 7, entries: 2 });
    assert.deepEqual(L.publicTotal(), { added: 10, corrected: 3, net: 7, entries: 2 });
    const before = state(L);
    assert.equal(L.correct({ accountId: A, key: 'k-c1', targetId: add.entryId, units: 3 }).status, 'replayed');
    assert.equal(state(L), before, 'correction retry changes nothing');
    throwsCode(() => L.correct({ accountId: A, key: 'k-c2', targetId: add.entryId, units: 8 }), 'CORRECTION_REFUSED'); // only 7 remain
    L.submit({ accountId: B, key: 'k-b', units: 5 });
    throwsCode(() => L.correct({ accountId: B, key: 'k-c3', targetId: add.entryId, units: 1 }), 'CORRECTION_REFUSED'); // other account's entry
    throwsCode(() => L.correct({ accountId: A, key: 'k-c4', targetId: 999, units: 1 }), 'CORRECTION_REFUSED'); // unknown target
    assert.equal(L.correct({ accountId: A, key: 'k-c5', targetId: add.entryId, units: 7 }).status, 'accepted'); // exactly the remainder
    assert.equal(L.accountTotal(A).net, 0);
    assert.ok(L.reconcile().ok);
  },

  entriesCannotBeOverwrittenOrDeleted(env) {
    const L = env.open();
    L.submit({ accountId: A, key: 'k-1', units: 5 });
    assert.throws(() => L.db.exec('UPDATE entries SET units = 1'), /append-only/);
    assert.throws(() => L.db.exec('DELETE FROM entries'), /append-only/);
    assert.equal(raw(L, 'SELECT units FROM entries')[0].units, 5);
  },

  reconciliationDetectsInjectedDrift(env) {
    const mk = () => { const L = env.open(); L.submit({ accountId: A, key: 'k-1', units: 10 }); L.submit({ accountId: A, key: 'k-2', units: 10 }); L.submit({ accountId: B, key: 'k-3', units: 5 }); return L; };
    const kinds = (L) => L.reconcile().drifts.map((d) => `${d.kind}${d.field ? `:${d.field}` : ''}`).sort();
    let L = mk(); assert.deepEqual(L.reconcile(), { ok: true, drifts: [] });
    L.db.exec("UPDATE account_totals SET added = added + 1 WHERE account_id = 'acct-001'");
    assert.deepEqual(kinds(L), ['ACCOUNT_TOTAL_MISMATCH:added', 'GLOBAL_VS_ACCOUNTS:added']);
    L = mk(); L.db.exec('UPDATE global_totals SET entries = entries - 1');
    assert.deepEqual(kinds(L), ['GLOBAL_TOTAL_MISMATCH:entries', 'GLOBAL_VS_ACCOUNTS:entries']);
    L = mk(); L.db.exec("DELETE FROM account_totals WHERE account_id = 'acct-002'");
    assert.ok(kinds(L).includes('MISSING_ACCOUNT_TOTALS'));
    L = mk(); L.db.exec('DROP TRIGGER entries_ai'); // a write that bypassed the aggregate
    L.db.exec("INSERT INTO entries (account_id, idem_key, kind, units, payload, created_at) VALUES ('acct-001', 'k-x', 'ADD', 2, 'x', 0)");
    assert.deepEqual(kinds(L), ['ACCOUNT_TOTAL_MISMATCH:added', 'ACCOUNT_TOTAL_MISMATCH:entries', 'GLOBAL_TOTAL_MISMATCH:added', 'GLOBAL_TOTAL_MISMATCH:entries']);
    L = mk(); L.db.exec('PRAGMA foreign_keys = OFF'); // consistent totals, but a correction pointing at nothing
    L.db.exec("INSERT INTO entries (account_id, idem_key, kind, units, corrects_id, payload, created_at) VALUES ('acct-001', 'k-y', 'CORRECTION', -1, 4242, 'y', 0)");
    assert.deepEqual(kinds(L), ['BAD_CORRECTION_LINK']);
    L = mk(); const e1 = raw(L, "SELECT id FROM entries WHERE idem_key='k-1'")[0].id; // over-correct one original while totals stay consistent
    for (const [k, u] of [['k-z1', -6], ['k-z2', -6]]) L.db.exec(`INSERT INTO entries (account_id, idem_key, kind, units, corrects_id, payload, created_at) VALUES ('acct-001', '${k}', 'CORRECTION', ${u}, ${e1}, 'z', 0)`);
    assert.deepEqual(kinds(L), ['OVER_CORRECTED']);
  },

  quotaRefusalBeforeBatchIsTypedAndLeavesNothing(env) {
    const L = env.open({ hooks: { beforeBatch: () => { throw new Error(QUOTA_MSG); } } });
    let e; try { L.submit({ accountId: A, key: 'k-1', units: 2 }); } catch (x) { e = x; }
    assert.ok(e instanceof LedgerError, 'write must be refused, not confirmed');
    assert.equal(e.code, 'QUOTA_EXHAUSTED'); assert.equal(e.retryable, true);
    assert.equal(L.entryCount(), 0);
    L.hooks = {}; // quota restored (midnight UTC reset or plan change): the same key now succeeds exactly once
    assert.equal(L.submit({ accountId: A, key: 'k-1', units: 2 }).status, 'accepted');
    assert.equal(L.submit({ accountId: A, key: 'k-1', units: 2 }).status, 'replayed');
    assert.deepEqual(L.publicTotal(), { added: 2, corrected: 0, net: 2, entries: 1 });
  },

  quotaRefusalMidBatchRollsBack(env) {
    const L = env.open({ hooks: { beforeStatement: (i) => { if (i === 1) throw new Error(QUOTA_MSG); } } });
    throwsCode(() => L.submit({ accountId: A, key: 'k-1', units: 2 }), 'QUOTA_EXHAUSTED');
    assert.equal(L.entryCount(), 0);
    assert.ok(L.reconcile().ok);
  },

  queryPlansUseTheExpectedIndexes(env) {
    const L = env.open();
    const plan = (sql, ...p) => raw(L, `EXPLAIN QUERY PLAN ${sql}`, ...p).map((r) => r.detail).join(' | ');
    assert.match(plan('SELECT id FROM entries WHERE account_id = ? AND idem_key = ?', A, 'k'), /USING (COVERING )?INDEX sqlite_autoindex_entries_1/);
    assert.match(plan('SELECT SUM(units) FROM entries WHERE corrects_id = ?', 1), /USING (COVERING )?INDEX entries_corrects/);
    assert.match(plan('SELECT * FROM account_totals WHERE account_id = ?', A), /PRIMARY KEY/);
    assert.match(plan('SELECT * FROM global_totals WHERE id = 1'), /PRIMARY KEY/);
  },
};

// ---- seeded randomised run: external oracle, invariant checked after every step -----------------------------------
const FAULTS = [['none', 0.62], ['quota', 0.08], ['mid', 0.09], ['crash-pre', 0.08], ['crash-post', 0.07], ['none', 0.06]];

export function randomRun(env, seed, { steps = 150 } = {}) { // protections to disable come from env (see mutation.test.mjs)
  const rng = mulberry32(seed); const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const path = env.tmp(); let tick = 0; const clock = () => 1_700_000_000_000 + tick++;
  let L = env.open({ path, clock });
  const accts = ['acct-001', 'acct-002', 'acct-003']; const intents = []; const tally = {};
  const pickFault = () => { let r = rng(); for (const [f, p] of FAULTS) { if ((r -= p) < 0) return f; } return 'none'; };
  const remaining = (t) => t.units - intents.filter((i) => i.target === t && i.applied).reduce((s, i) => s + i.units, 0);

  function attempt(it, fault, units = it.units) {
    tally[fault] = (tally[fault] ?? 0) + 1;
    const wasApplied = it.applied; const willApply = !wasApplied && (it.kind === 'ADD' || it.units <= remaining(it.target));
    L.hooks = {
      quota: { beforeBatch: () => { throw new Error(QUOTA_MSG); } },
      mid: { beforeStatement: (i) => { if (i === 1) throw new Error('Network connection lost.'); } },
      'crash-pre': { beforeCommit: () => { throw new Crash(); } },
      'crash-post': { afterCommit: () => { throw new Crash(); } },
    }[fault] ?? {};
    let res; let err;
    try { res = it.kind === 'ADD' ? L.submit({ accountId: it.acct, key: it.key, units }) : L.correct({ accountId: it.acct, key: it.key, units, targetId: it.target.entryId }); } catch (e) { err = e; }
    L.hooks = {};
    if (err instanceof Crash) { // process death: reopen the same file; no response was delivered
      L.close(); L = env.open({ path, clock });
      assert.ok(fault.startsWith('crash'), 'unexpected crash');
      if (fault === 'crash-post' && willApply) it.applied = true;
      return { kind: 'lost' };
    }
    if (fault === 'quota' || fault === 'mid') {
      assert.ok(err instanceof LedgerError && err.retryable && err.code === (fault === 'quota' ? 'QUOTA_EXHAUSTED' : 'STORAGE_TRANSIENT'), `fault ${fault} must be a typed retryable refusal, got ${err ?? JSON.stringify(res)}`);
      return { kind: 'refused-retryable' };
    }
    assert.ok(!err || err instanceof LedgerError, `unexpected ${err}`);
    if (units !== it.units) { assert.ok(err?.code === 'KEY_REUSED_DIFFERENT_PAYLOAD', 'changed payload must be rejected'); return { kind: 'conflict' }; }
    if (wasApplied) { assert.equal(res?.status, 'replayed', `retry of an applied entry must replay (${err ?? ''})`); assert.ok(it.entryId === undefined || res.entryId === it.entryId); it.entryId = res.entryId; it.confirmed = true; return { kind: 'replayed' }; }
    if (willApply) { assert.equal(res?.status, 'accepted', `expected accepted (${err ?? ''})`); it.applied = true; it.entryId = res.entryId; it.confirmed = true; return { kind: 'accepted' }; }
    assert.equal(err?.code, 'CORRECTION_REFUSED'); it.refused = true; it.confirmed = true; return { kind: 'refused' };
  }

  function invariants() {
    const live = intents.filter((i) => i.applied);
    const sum = (arr, k) => arr.filter((i) => i.kind === k).reduce((s, i) => s + i.units, 0);
    assert.deepEqual(L.publicTotal(), { added: sum(live, 'ADD'), corrected: sum(live, 'CORRECTION'), net: sum(live, 'ADD') - sum(live, 'CORRECTION'), entries: live.length });
    for (const a of accts) { const m = live.filter((i) => i.acct === a); assert.deepEqual(L.accountTotal(a), { added: sum(m, 'ADD'), corrected: sum(m, 'CORRECTION'), net: sum(m, 'ADD') - sum(m, 'CORRECTION'), entries: m.length }); }
    assert.equal(L.entryCount(), live.length);
    const r = L.reconcile(); assert.ok(r.ok, JSON.stringify(r.drifts));
  }

  let n = 0;
  try {
    for (let step = 0; step < steps; step++) {
      const r = rng(); const open = intents.filter((i) => !i.confirmed); const done = intents.filter((i) => i.confirmed && i.applied);
      if (r < 0.35 || !intents.length) { const it = { acct: accts[ri(0, 2)], key: `k-${++n}`, kind: 'ADD', units: ri(1, 50) }; intents.push(it); attempt(it, pickFault()); }
      else if (r < 0.55 && open.length) attempt(open[ri(0, open.length - 1)], pickFault());
      else if (r < 0.65 && done.length) { const it = done[ri(0, done.length - 1)]; attempt(it, 'none'); }
      else if (r < 0.80) { const adds = done.filter((i) => i.kind === 'ADD'); if (adds.length) { const t = adds[ri(0, adds.length - 1)]; const it = { acct: t.acct, key: `k-${++n}`, kind: 'CORRECTION', units: ri(1, t.units + 2), target: t }; intents.push(it); attempt(it, pickFault()); } }
      else if (r < 0.86 && done.length) { const it = done[ri(0, done.length - 1)]; attempt(it, 'none', it.units + 1); }
      invariants();
    }
    // drain: a client that keeps retrying pending entries ends with every intent resolved exactly once
    for (const it of intents.filter((i) => !i.confirmed)) attempt(it, 'none');
    invariants();
  } catch (e) { e.message = `seed=${seed} step-context: ${e.message}`; throw e; }
  const result = { seed, intents: intents.length, applied: intents.filter((i) => i.applied).length, tally };
  L.close();
  return result;
}
