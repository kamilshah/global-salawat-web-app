// SYNTHETIC REFERENCE LEDGER (test oracle / local spike). NOT product code.
//
// Authority: Owner decision OD-B (issue #37, comment of 2026-12-26): a synthetic ledger spike on a local runtime,
// synthetic data only, no Cloudflare, no deployment. Provisional against the counting model in issue #25 (revision 8, incl. the Owner's C-024
// decision: the public total is a rounded, batched view of the CURRENT corrected total and may decrease). #25 is a design task that is not
// complete; reconcile this file with the accepted design before relying on it. Revision 7's monotone publication is withdrawn.
// It is a deliberately simple, in-memory, serial model: it checks the *rules*, not a database. It says nothing about
// D1 transactions, real concurrency, CPU or quotas (all NOT TESTED here).
//
// `faults` switch individual protections off so the mutation tests can prove the suite notices (see mutation.test.mjs).

export class LedgerError extends Error {
  constructor(code) { super(code); this.code = code; }
}

export const DEFAULTS = Object.freeze({
  MAX_OP_AGE_MS: 14 * 864e5, // proposal in #25, [TBD]
  CLOCK_SKEW_MS: 5 * 6e4, // proposal, [TBD]
  MONTH_GRACE_MS: 6 * 36e5, // proposal, [TBD]
  MAX_UNITS_PER_OP: 10_000, // synthetic value, [TBD] in the real design
  FOLD_CHUNK_ROWS: 3,
  PUB_STEP: 10, PUB_MIN_CONTRIBUTORS: 3, PUB_MIN_TOTAL_CONTRIBUTORS: 3, PUB_MIN_DELTA: 10,
});

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date (YYYY-MM-DD) of an instant in an IANA zone. */
export function localDate(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export const monthOf = (date) => date.slice(0, 7);
/** Latest instant any supported zone (UTC-12) can still be in month M, plus grace. */
export function closeEligibleAt(month, graceMs) {
  const [y, m] = month.split('-').map(Number);
  return Date.UTC(y, m, 1, 12, 0, 0) + graceMs; // Date.UTC month is 0-based, so `m` is the next month
}
export function addCalendarMonths(ms, n) {
  const d = new Date(ms); const day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime();
}

export class Ledger {
  constructor({ clock, params = {}, faults = [] } = {}) {
    this.clock = clock; // () => ms, injected so tests control time
    this.p = { ...DEFAULTS, ...params };
    this.faults = new Set(faults);
    this.s = {
      accounts: {}, groups: {}, ledger: [], keys: {}, global: { gross: 0, corrected: 0 }, months: {},
      folds: {}, chunks: [], published: 0, basis: null, windowContributors: [], everContributors: [], nextId: 1, halted: [],
    };
    this.journal = { deletedAccounts: [], deletedGroups: [] }; // non-personal opaque markers, survive restore
    this.markers = { accounts: new Set(), groups: new Set() };
    this.crashAt = null; // failure injection: { point, nth }
  }

  has(f) { return this.faults.has(f); }
  now() { return this.clock(); }
  month(m) { return (this.s.months[m] ??= { state: 'OPEN', accepted: 0, live: 0, aggregate: 0, pool: 0, acceptedRows: 0, liveRows: 0, aggregateRows: 0, poolRows: 0 }); }

  /** One serial transaction: any throw (including injected crashes) restores the previous state. */
  tx(fn) {
    const before = structuredClone(this.s);
    try { return fn(); } catch (e) { this.s = before; throw e; }
  }
  injectCrash(point) {
    if (this.crashAt && this.crashAt.point === point && --this.crashAt.nth <= 0) { this.crashAt = null; throw new Error(`CRASH@${point}`); }
  }
  attempt(fn) {
    try { return { ok: true, ...this.tx(fn) }; } catch (e) { if (e instanceof LedgerError) return { ok: false, code: e.code }; throw e; }
  }

  // ---- accounts and groups -------------------------------------------------------------------------------------
  createAccount(id, tz = 'UTC') {
    this.s.accounts[id] = { id, state: 'ACTIVE', tz, lifetime: 0, folded: 0, createdAt: this.now(), lastAcceptedAt: null, warnedAt: null };
  }
  createGroup(id, ownerId) { this.s.groups[id] = { id, state: 'ACTIVE', total: 0, folded: 0, members: [ownerId], createdAt: this.now(), lastAcceptedAt: null }; }
  join(groupId, accountId) { const g = this.s.groups[groupId]; if (!g.members.includes(accountId)) g.members.push(accountId); }
  leave(groupId, accountId) { const g = this.s.groups[groupId]; g.members = g.members.filter((m) => m !== accountId); }

  // ---- submissions ---------------------------------------------------------------------------------------------
  static hash(o) { return JSON.stringify([o.opId, o.kind, o.units, o.groupId ?? null, o.claimedAgeMs, o.correctsId ?? null]); }

  /** An accepted ADD. `claimedAgeMs` = sentAt - claimedOccurredAt (the only client time the server uses). */
  submit({ accountId, opId, units, groupId = null, claimedAgeMs = 0 }) {
    return this.attempt(() => this.#accept({ accountId, opId, units, groupId, claimedAgeMs, kind: 'ADD' }));
  }
  correct({ accountId, opId, submissionId, units }) {
    return this.attempt(() => this.#accept({ accountId, opId, units: -units, correctsId: submissionId, claimedAgeMs: 0, kind: 'CORRECTION' }));
  }

  #accept(op) {
    const a = this.s.accounts[op.accountId];
    if (!a) throw new LedgerError(this.markers.accounts.has(op.accountId) ? 'ACCOUNT_DELETED' : 'ACCOUNT_UNKNOWN');
    if (a.state !== 'ACTIVE') throw new LedgerError('ACCOUNT_DELETING');
    const key = `${op.accountId}|${op.opId}`;
    const h = Ledger.hash(op);
    const prior = this.s.keys[key];
    if (prior && !this.has('skip-idempotency')) {
      if (prior.hash !== h) throw new LedgerError('OP_CONFLICT');
      return { ...prior.response, replay: true }; // no re-validation, no recount
    }
    if (op.kind === 'ADD') {
      if (!Number.isInteger(op.units) || op.units <= 0 || op.units > this.p.MAX_UNITS_PER_OP) throw new LedgerError('OP_INVALID');
      if (op.claimedAgeMs < -this.p.CLOCK_SKEW_MS) throw new LedgerError('OP_INVALID_TIME');
      if (op.claimedAgeMs > this.p.MAX_OP_AGE_MS && !this.has('no-max-age')) throw new LedgerError('OP_TOO_OLD');
    }
    const T = this.now();
    let groupId = null; let row;
    if (op.kind === 'ADD') {
      if (op.groupId) {
        const g = this.s.groups[op.groupId];
        if (!g || g.state !== 'ACTIVE' || !g.members.includes(op.accountId)) throw new LedgerError('GROUP_MEMBERSHIP_INVALID');
        groupId = op.groupId;
      }
      const eff = T - Math.max(op.claimedAgeMs, 0);
      let m = monthOf(localDate(eff, a.tz)); let late = false;
      if (this.month(m).state !== 'OPEN') { m = monthOf(localDate(T, a.tz)); late = true; }
      if (this.month(m).state !== 'OPEN') throw new LedgerError('MONTH_NOT_OPEN');
      row = { id: this.s.nextId++, accountId: op.accountId, groupId, units: op.units, kind: 'ADD', month: m, opId: op.opId, late };
    } else {
      const orig = this.s.ledger.find((r) => r.id === op.correctsId && r.accountId === op.accountId && r.kind === 'ADD');
      if (!orig) throw new LedgerError('CORRECTION_TARGET_INVALID');
      if (this.month(orig.month).state !== 'OPEN') throw new LedgerError('MONTH_CLOSED');
      const done = this.s.ledger.filter((r) => r.kind === 'CORRECTION' && r.corrects === orig.id).reduce((x, r) => x - r.units, 0);
      if (-op.units > orig.units - done && !this.has('over-correct')) throw new LedgerError('CORRECTION_EXCEEDS_REMAINING');
      groupId = orig.groupId;
      row = { id: this.s.nextId++, accountId: op.accountId, groupId, units: op.units, kind: 'CORRECTION', corrects: orig.id, month: orig.month, opId: op.opId };
    }
    this.s.ledger.push(row);
    const mo = this.month(row.month);
    mo.accepted += row.units; mo.live += row.units; mo.acceptedRows++; mo.liveRows++;
    a.lifetime += row.units;
    if (row.kind === 'ADD') a.lastAcceptedAt = T;
    if (groupId) { const g = this.s.groups[groupId]; g.total += row.units; if (row.kind === 'ADD') g.lastAcceptedAt = T; }
    if (!groupId && this.has('personal-increments-group')) { const g = Object.values(this.s.groups)[0]; if (g) g.total += row.units; }
    if (row.kind === 'ADD') {
      this.s.global.gross += row.units;
      if (groupId && this.has('group-double-counts-global')) this.s.global.gross += row.units;
      if (!this.s.windowContributors.includes(row.accountId)) this.s.windowContributors.push(row.accountId);
      if (!this.s.everContributors.includes(row.accountId)) this.s.everContributors.push(row.accountId);
    } else {
      this.s.global.corrected += -row.units;
      if (!this.s.windowContributors.includes(row.accountId)) this.s.windowContributors.push(row.accountId); // corrections count towards the window cohort (#25 section 9)
    }
    const response = { submissionId: row.id, acceptedAt: T, groupId, month: row.month, lateAttribution: !!row.late };
    this.s.keys[key] = { hash: h, response };
    return response;
  }

  // ---- month aggregation (plan -> chunked move+delete -> verify) -------------------------------------------------
  /** Phase A: flip OPEN->CLOSING, snapshot rows, V1 gate. Nothing is deleted here. */
  planMonth(m) {
    return this.attempt(() => {
      const mo = this.month(m);
      if (mo.state !== 'OPEN') throw new LedgerError('MONTH_NOT_OPEN');
      if (this.now() < closeEligibleAt(m, this.p.MONTH_GRACE_MS) && !this.has('close-early')) throw new LedgerError('MONTH_NOT_ELIGIBLE');
      mo.state = 'CLOSING';
      const rows = this.s.ledger.filter((r) => r.month === m);
      const snap = { rows: rows.length, units: rows.reduce((x, r) => x + r.units, 0), pool: mo.pool, poolRows: mo.poolRows };
      this.s.folds[m] = { snap, cursor: 0, seq: 0 };
      const v1 = snap.units === mo.live && snap.rows === mo.liveRows && mo.live === mo.accepted - mo.aggregate - mo.pool;
      if (!v1 && !this.has('no-v1')) { mo.state = 'HALTED'; this.s.halted.push({ month: m, reason: 'V1' }); return { halted: 'V1' }; }
      mo.state = 'PLANNED';
      return { halted: null };
    });
  }
  /** Phase B: one chunk, one transaction. Returns { done }. */
  foldChunk(m) {
    return this.attempt(() => {
      const mo = this.month(m); const run = this.s.folds[m];
      if (!run || !['PLANNED', 'FOLDING'].includes(mo.state)) throw new LedgerError('MONTH_NOT_FOLDABLE');
      const rows = this.s.ledger.filter((r) => r.month === m && r.id > run.cursor).sort((x, y) => x.id - y.id).slice(0, this.p.FOLD_CHUNK_ROWS);
      if (!rows.length) return { done: true };
      const lo = rows[0].id; const hi = rows.at(-1).id; const seq = run.seq;
      if (this.s.chunks.some((c) => c.month === m && c.seq === seq) && !this.has('no-chunk-pk')) throw new LedgerError('CHUNK_ALREADY_APPLIED');
      const u = rows.reduce((x, r) => x + r.units, 0);
      this.s.chunks.push({ month: m, seq, lo, hi, rows: rows.length, units: u });
      if (!this.has('fold-without-aggregate')) { mo.aggregate += u; mo.aggregateRows += rows.length; }
      mo.live -= u; mo.liveRows -= rows.length;
      for (const r of rows) {
        const a = this.s.accounts[r.accountId]; if (a) a.folded += r.units;
        const g = r.groupId && this.s.groups[r.groupId]; if (g) g.folded += r.units;
      }
      this.injectCrash('fold-before-delete');
      if (!this.has('fold-without-delete')) this.s.ledger = this.s.ledger.filter((r) => !(r.month === m && r.id >= lo && r.id <= hi));
      run.cursor = hi; run.seq++; mo.state = 'FOLDING';
      return { done: false, rows: rows.length };
    });
  }
  /** Phase C: V2 then CLOSED, else HALTED (detail already gone; totals and chunk records remain for forensics). */
  verifyMonth(m) {
    return this.attempt(() => {
      const mo = this.month(m); const run = this.s.folds[m];
      if (this.s.ledger.some((r) => r.month === m)) throw new LedgerError('MONTH_HAS_ROWS');
      const chunkUnits = this.s.chunks.filter((c) => c.month === m).reduce((x, c) => x + c.units, 0);
      const ok = mo.aggregate + (mo.pool - run.snap.pool) === run.snap.units && chunkUnits === mo.aggregate && mo.live === 0 && mo.liveRows === 0 && mo.accepted === mo.aggregate + mo.pool;
      const closes = ok || this.has('no-v2');
      mo.state = closes ? 'CLOSED' : 'HALTED';
      if (!closes) this.s.halted.push({ month: m, reason: 'V2' });
      return { closed: closes };
    });
  }
  /** Convenience: run the whole fold, retrying crashed chunks (a crash rolls back, the next attempt recomputes). */
  foldMonth(m, { maxAttempts = 100 } = {}) {
    const plan = this.planMonth(m); if (!plan.ok || plan.halted) return plan;
    for (let i = 0; i < maxAttempts; i++) {
      let r; try { r = this.foldChunk(m); } catch (e) { if (String(e.message).startsWith('CRASH@')) continue; throw e; }
      if (!r.ok) return r; if (r.done) return this.verifyMonth(m);
    }
    return { ok: false, code: 'TOO_MANY_ATTEMPTS' };
  }

  // ---- deletion ------------------------------------------------------------------------------------------------
  /** `guard` runs inside the transaction so eligibility is re-read at the moment of deletion (a late accepted op wins). */
  deleteAccountBegin(id, guard = () => true) { return this.attempt(() => { const a = this.s.accounts[id]; if (!a || a.state !== 'ACTIVE') throw new LedgerError('ACCOUNT_NOT_ACTIVE'); if (!guard(a)) throw new LedgerError('NO_LONGER_ELIGIBLE'); a.state = 'DELETING'; return {}; }); }
  /** Move up to `chunk` of the account's rows into the unattributed pool of their month (works in OPEN and CLOSING months). */
  deleteAccountChunk(id, chunk = this.p.FOLD_CHUNK_ROWS) {
    return this.attempt(() => {
      const a = this.s.accounts[id]; if (!a || a.state !== 'DELETING') throw new LedgerError('ACCOUNT_NOT_DELETING');
      const rows = this.s.ledger.filter((r) => r.accountId === id).slice(0, chunk);
      for (const r of rows) {
        const mo = this.month(r.month);
        if (!this.has('delete-account-drops-units')) { mo.pool += r.units; mo.poolRows++; }
        mo.live -= r.units; mo.liveRows--;
        a.folded += r.units;
        const g = r.groupId && this.s.groups[r.groupId]; if (g) g.folded += r.units;
        this.s.ledger = this.s.ledger.filter((x) => x.id !== r.id);
      }
      this.injectCrash('account-chunk-after');
      return { remaining: this.s.ledger.filter((r) => r.accountId === id).length };
    });
  }
  deleteAccountFinish(id) {
    return this.attempt(() => {
      const a = this.s.accounts[id]; if (!a || a.state !== 'DELETING') throw new LedgerError('ACCOUNT_NOT_DELETING');
      if (this.s.ledger.some((r) => r.accountId === id)) throw new LedgerError('ROWS_REMAIN');
      for (const g of Object.values(this.s.groups)) g.members = g.members.filter((m) => m !== id);
      for (const k of Object.keys(this.s.keys)) if (k.startsWith(`${id}|`)) delete this.s.keys[k];
      this.s.windowContributors = this.s.windowContributors.filter((x) => x !== id);
      this.s.everContributors = this.s.everContributors.filter((x) => x !== id);
      delete this.s.accounts[id];
      if (this.has('delete-account-reduces-global')) this.s.global.gross -= 1;
      this.markers.accounts.add(id);
      if (!this.journal.deletedAccounts.includes(id)) this.journal.deletedAccounts.push(id);
      return {};
    });
  }
  deleteAccountChunkLoop(id) { for (let i = 0; i < 1000; i++) { const c = this.deleteAccountChunk(id); if (!c.ok) return c; if (c.remaining === 0) return c; } return { ok: false, code: 'TOO_MANY_CHUNKS' }; }
  deleteAccount(id) {
    const b = this.deleteAccountBegin(id); if (!b.ok) return b;
    const c = this.deleteAccountChunkLoop(id); if (!c.ok) return c;
    return this.deleteAccountFinish(id);
  }
  deleteGroup(id) {
    return this.attempt(() => {
      const g = this.s.groups[id]; if (!g || g.state !== 'ACTIVE') throw new LedgerError('GROUP_NOT_ACTIVE');
      for (const r of this.s.ledger) if (r.groupId === id) r.groupId = null;
      delete this.s.groups[id];
      if (this.has('group-delete-reduces-global')) this.s.global.gross -= 1;
      this.markers.groups.add(id);
      if (!this.journal.deletedGroups.includes(id)) this.journal.deletedGroups.push(id);
      return {};
    });
  }

  // ---- inactivity (invocable procedures; no scheduler, no email provider: OD-C) ------------------------------------
  /** Records a warning for accounts inactive >= 5 calendar months. `sender` is a fake in tests. */
  warnInactive(sender) {
    const T = this.now(); const warned = [];
    for (const a of Object.values(this.s.accounts)) {
      const base = a.lastAcceptedAt ?? a.createdAt;
      if (a.state === 'ACTIVE' && !a.warnedAt && T >= addCalendarMonths(base, 5)) { sender(a.id); a.warnedAt = T; warned.push(a.id); }
    }
    return warned;
  }
  /** Deletes accounts inactive for 6 calendar months + MAX_OP_AGE; the check is repeated inside the deletion transaction. */
  deleteInactive() {
    const deleted = [];
    const eligible = (a) => { const base = a.lastAcceptedAt ?? a.createdAt; return a.state === 'ACTIVE' && (a.warnedAt || this.has('no-warning-needed')) && this.now() >= addCalendarMonths(base, 6) + this.p.MAX_OP_AGE_MS; };
    for (const id of Object.keys(this.s.accounts)) {
      if (!eligible(this.s.accounts[id])) continue;
      if (this.deleteAccountBegin(id, eligible).ok) { this.deleteAccountChunkLoop(id); this.deleteAccountFinish(id); deleted.push(id); }
    }
    return deleted;
  }

  // ---- publication ---------------------------------------------------------------------------------------------
  internalTotal() { return this.s.global.gross - this.s.global.corrected; }
  /** Fixed-boundary batch (#25 rev 8 section 9, Owner decision C-024): candidate = floor_step(I); published only if the window cohort
   *  (accounts with an add OR a correction) and the total cohort pass and |candidate - P| >= PUB_MIN_DELTA (symmetric: increases and
   *  decreases gated alike; the first publication has no prior P). P is NOT monotone. Records publication_basis (G, C, I, P). */
  publish() {
    const { PUB_STEP: step, PUB_MIN_CONTRIBUTORS: minC, PUB_MIN_TOTAL_CONTRIBUTORS: minT, PUB_MIN_DELTA: minD } = this.p;
    const g = this.s.global; const I = this.internalTotal(); const cand = Math.floor(I / step) * step;
    const prior = this.s.basis ? this.s.basis.P : null;
    const delta = prior === null ? Infinity : (this.has('delta-up-only') ? cand - prior : Math.abs(cand - prior));
    const cohort = this.s.windowContributors.length >= minC && this.s.everContributors.length >= minT;
    const gate = cohort && (this.has('no-min-delta') || delta >= minD);
    if (gate || (this.has('publish-ignores-threshold') && cand !== (prior ?? -1))) {
      const P = this.has('publish-monotone') ? Math.max(prior ?? 0, cand) : cand; // 'publish-monotone' = the withdrawn revision 7 rule
      this.s.published = P; this.s.basis = { G: g.gross, C: g.corrected, I, P: this.has('publish-stale-basis') ? (prior ?? P) : P };
    }
    this.s.windowContributors = [];
    return this.publicView();
  }
  /** The only thing the public endpoint returns. */
  publicView() {
    const view = { total: this.s.everContributors.length >= this.p.PUB_MIN_TOTAL_CONTRIBUTORS || this.has('publish-ignores-threshold') ? this.s.published : null, label: 'Salawat submitted by participants' };
    if (this.has('public-leaks-account')) view.lastContributor = this.s.ledger.at(-1)?.accountId ?? null;
    return view;
  }

  // ---- backup, restore, snapshot -------------------------------------------------------------------------------
  backup() { return structuredClone(this.s); }
  restore(b) { this.s = structuredClone(b); }
  /** After a restore: re-apply the non-personal journal before serving, resuming nothing silently. */
  repurge() {
    for (const id of this.journal.deletedAccounts) if (this.s.accounts[id]) this.deleteAccount(id);
    for (const id of this.journal.deletedGroups) if (this.s.groups[id]) this.deleteGroup(id);
    for (const id of this.journal.deletedAccounts) this.markers.accounts.add(id);
  }
  snapshot() { return structuredClone(this.s); }
}
