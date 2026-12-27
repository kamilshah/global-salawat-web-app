// SYNTHETIC LOCAL SPIKE (issue #14, Owner decision OD-B). Local SQLite (node:sqlite), NOT Cloudflare D1.
// Test oracle for the count-write design in docs/research/COUNT-WRITE-INTEGRITY.md. Not product code.
// Says nothing about D1 behaviour, Worker CPU, quotas or network.
//
// `faults` switch individual protections OFF so the mutation tests can prove each test notices.
import { DatabaseSync } from 'node:sqlite';

export class LedgerError extends Error {
  constructor(code, retryable, detail = '') { super(`${code}${detail ? `: ${detail}` : ''}`); this.code = code; this.retryable = retryable; }
}
/** Simulated process death: nothing is rolled back, no response is ever sent. */
export class Crash extends Error {}

export const MAX_UNITS = 1_000_000; // synthetic bound, [TBD] in the real design

const SCHEMA = (f) => `
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY,
  account_id TEXT NOT NULL,
  idem_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('ADD','CORRECTION')),
  units INTEGER NOT NULL,
  corrects_id INTEGER REFERENCES entries(id),
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  ${f.has('no-unique') ? '' : 'UNIQUE (account_id, idem_key),'}
  CHECK ((kind='ADD' AND units>0 AND corrects_id IS NULL) OR (kind='CORRECTION' AND units<0 AND corrects_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS entries_corrects ON entries(corrects_id) WHERE corrects_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS account_totals (
  account_id TEXT PRIMARY KEY, added INTEGER NOT NULL, corrected INTEGER NOT NULL, entries INTEGER NOT NULL,
  CHECK (added >= 0 AND corrected >= 0 AND corrected <= added)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS global_totals (
  id INTEGER PRIMARY KEY CHECK (id = 1), added INTEGER NOT NULL, corrected INTEGER NOT NULL, entries INTEGER NOT NULL,
  CHECK (added >= 0 AND corrected >= 0 AND corrected <= added)
);
INSERT OR IGNORE INTO global_totals VALUES (1, 0, 0, 0);
${f.has('app-aggregate') ? '' : `
CREATE TRIGGER IF NOT EXISTS entries_ai AFTER INSERT ON entries BEGIN
  INSERT OR IGNORE INTO account_totals VALUES (NEW.account_id, 0, 0, 0);
  UPDATE account_totals SET added=added+MAX(NEW.units,0), corrected=corrected+MAX(-NEW.units,0), entries=entries+1 WHERE account_id=NEW.account_id;
  UPDATE global_totals SET added=added+MAX(NEW.units,0), corrected=corrected+MAX(-NEW.units,0), entries=entries+1 WHERE id=1;
END;`}
${f.has('no-append-only') ? '' : `
CREATE TRIGGER IF NOT EXISTS entries_no_update BEFORE UPDATE ON entries BEGIN SELECT RAISE(ABORT,'entries is append-only'); END;
CREATE TRIGGER IF NOT EXISTS entries_no_delete BEFORE DELETE ON entries BEGIN SELECT RAISE(ABORT,'entries is append-only'); END;`}
`;

const AGG_ACCOUNT_INIT = `INSERT OR IGNORE INTO account_totals VALUES (?, 0, 0, 0)`;
const AGG_ACCOUNT = `UPDATE account_totals SET added=added+?, corrected=corrected+?, entries=entries+1 WHERE account_id=?`;
const AGG_GLOBAL = `UPDATE global_totals SET added=added+?, corrected=corrected+?, entries=entries+1 WHERE id=1`;
const COLS = 'account_id, idem_key, kind, units, corrects_id, payload, created_at';

/** Map a raw storage error to a typed, client-actionable one. Messages follow the D1 error list (docs), local errors added. */
export function classify(e) {
  if (e instanceof LedgerError || e instanceof Crash) return e;
  const m = String(e?.message ?? e);
  if (/exceeded D1's .*(limit)/i.test(m) || /Exceeded maximum DB size/i.test(m)) return new LedgerError('QUOTA_EXHAUSTED', true, 'write refused; keep the entry pending');
  if (/database is locked|SQLITE_BUSY|overloaded|Network connection lost|was reset|reset because/i.test(m)) return new LedgerError('STORAGE_TRANSIENT', true, m);
  if (/constraint failed|CHECK constraint|FOREIGN KEY|UNIQUE constraint/i.test(m)) return new LedgerError('INVARIANT_VIOLATION', false, m);
  return new LedgerError('UNKNOWN_FAILURE', true, m); // all writes are idempotent, so retrying with the same key is safe
}

export class Ledger {
  /** @param {{path?:string, clock?:()=>number, faults?:string[], hooks?:object}} o */
  constructor({ path = ':memory:', clock = () => 1_700_000_000_000, faults = [], hooks = {} } = {}) {
    this.faults = new Set(faults); this.clock = clock; this.hooks = hooks; this.path = path;
    this.db = new DatabaseSync(path);
    this.db.exec(SCHEMA(this.faults));
    this.m = { statements: 0, batches: 0 };
  }
  static open(o) { return new Ledger(o); }
  close() { this.db.close(); }
  has(f) { return this.faults.has(f); }

  /** Emulates D1 `db.batch([...])`: statements run in order in ONE transaction; any failure rolls all back. */
  #batch(stmts) {
    this.hooks.beforeBatch?.();
    this.m.batches++;
    const tx = !this.has('no-tx');
    if (tx) this.db.exec('BEGIN IMMEDIATE');
    try {
      const out = stmts.map(([sql, ...p], i) => {
        this.hooks.beforeStatement?.(i);
        this.m.statements++;
        const st = this.db.prepare(sql);
        return /^\s*select/i.test(sql) ? { rows: st.all(...p) } : { changes: st.run(...p).changes };
      });
      this.hooks.beforeCommit?.();
      if (tx) this.db.exec('COMMIT');
      this.hooks.afterCommit?.();
      return out;
    } catch (e) {
      if (tx && !(e instanceof Crash)) { try { this.db.exec('ROLLBACK'); } catch { /* not in a transaction */ } }
      throw e;
    }
  }

  #write(kind, { accountId, key, units, targetId = null }) {
    if (typeof accountId !== 'string' || !accountId || typeof key !== 'string' || !key || key.length > 64 || !Number.isSafeInteger(units) || units <= 0 || units > MAX_UNITS || (kind === 'CORRECTION' && !Number.isSafeInteger(targetId))) {
      throw new LedgerError('INVALID_REQUEST', false);
    }
    const payload = JSON.stringify([kind, units, targetId]);
    const now = this.clock();
    const conflict = this.has('no-unique') ? 'ON CONFLICT DO NOTHING' : 'ON CONFLICT(account_id, idem_key) DO NOTHING';
    const insert = kind === 'ADD'
      ? [`INSERT INTO entries (${COLS}) VALUES (?, ?, 'ADD', ?, NULL, ?, ?) ${conflict}`, accountId, key, units, payload, now]
      : [`INSERT INTO entries (${COLS}) SELECT ?, ?, 'CORRECTION', ?, a.id, ?, ?
           FROM entries a WHERE a.id = ? AND a.account_id = ? AND a.kind = 'ADD'
           ${this.has('no-overcorrect-guard') ? '' : 'AND a.units + COALESCE((SELECT SUM(c.units) FROM entries c WHERE c.corrects_id = a.id), 0) >= ?'}
           ${conflict}`,
        accountId, key, -units, payload, now, targetId, accountId, ...(this.has('no-overcorrect-guard') ? [] : [units])];
    const read = ['SELECT id, kind, units, payload, created_at FROM entries WHERE account_id = ? AND idem_key = ?', accountId, key];
    let created = false; let row;
    try {
      const [ins, sel] = this.#batch([insert, read]);
      created = ins.changes === 1; row = sel.rows[0];
      if (created && this.has('app-aggregate')) { // MUTANT: aggregates maintained by the app in a second, separate commit
        this.#batch([[AGG_ACCOUNT_INIT, accountId], [AGG_ACCOUNT, Math.max(row.units, 0), Math.max(-row.units, 0), accountId], [AGG_GLOBAL, Math.max(row.units, 0), Math.max(-row.units, 0)]]);
      }
    } catch (e) {
      const err = classify(e);
      if (err instanceof Crash) throw err;
      if (this.has('false-confirm')) return { status: 'accepted', entryId: -1, units, createdAt: now }; // MUTANT: confirms a write it did not make
      throw err;
    }
    if (!row) throw new LedgerError(kind === 'CORRECTION' ? 'CORRECTION_REFUSED' : 'INVARIANT_VIOLATION', false);
    if (row.payload !== payload && !this.has('no-payload-check')) throw new LedgerError('KEY_REUSED_DIFFERENT_PAYLOAD', false);
    return { status: created ? 'accepted' : 'replayed', entryId: row.id, kind: row.kind, units: Math.abs(row.units), createdAt: row.created_at };
  }

  submit(req) { return this.#write('ADD', req); }
  correct(req) { return this.#write('CORRECTION', req); }

  publicTotal() {
    const g = this.db.prepare('SELECT added, corrected, entries FROM global_totals WHERE id = 1').get();
    return { added: g.added, corrected: g.corrected, net: g.added - g.corrected, entries: g.entries };
  }
  accountTotal(accountId) {
    const a = this.db.prepare('SELECT added, corrected, entries FROM account_totals WHERE account_id = ?').get(accountId);
    return a ? { added: a.added, corrected: a.corrected, net: a.added - a.corrected, entries: a.entries } : { added: 0, corrected: 0, net: 0, entries: 0 };
  }
  entryCount() { return this.db.prepare('SELECT COUNT(*) n FROM entries').get().n; }

  /** Recompute every aggregate from the append-only entries and report (never repair) any drift. */
  reconcile() {
    if (this.has('blind-reconcile')) return { ok: true, drifts: [] };
    const q = (sql) => this.db.prepare(sql).all();
    const drifts = [];
    const fromEntries = new Map(q(`SELECT account_id, COALESCE(SUM(CASE WHEN kind='ADD' THEN units END),0) added,
      COALESCE(-SUM(CASE WHEN kind='CORRECTION' THEN units END),0) corrected, COUNT(*) entries FROM entries GROUP BY account_id`).map((r) => [r.account_id, r]));
    const totals = new Map(q('SELECT * FROM account_totals').map((r) => [r.account_id, r]));
    let sumAdded = 0; let sumCorrected = 0; let sumEntries = 0;
    for (const id of new Set([...fromEntries.keys(), ...totals.keys()])) {
      const e = fromEntries.get(id) ?? { added: 0, corrected: 0, entries: 0 }; const t = totals.get(id);
      if (!t) { drifts.push({ kind: 'MISSING_ACCOUNT_TOTALS', accountId: id }); continue; }
      for (const f of ['added', 'corrected', 'entries']) if (t[f] !== e[f]) drifts.push({ kind: 'ACCOUNT_TOTAL_MISMATCH', accountId: id, field: f, aggregate: t[f], expected: e[f] });
      sumAdded += t.added; sumCorrected += t.corrected; sumEntries += t.entries;
    }
    const g = this.db.prepare('SELECT * FROM global_totals WHERE id = 1').get();
    const src = { added: 0, corrected: 0, entries: 0 };
    for (const e of fromEntries.values()) for (const f of Object.keys(src)) src[f] += e[f];
    const accts = { added: sumAdded, corrected: sumCorrected, entries: sumEntries };
    for (const f of Object.keys(src)) {
      if (g[f] !== src[f]) drifts.push({ kind: 'GLOBAL_TOTAL_MISMATCH', field: f, aggregate: g[f], expected: src[f] }); // vs the entries (source of truth)
      if (g[f] !== accts[f]) drifts.push({ kind: 'GLOBAL_VS_ACCOUNTS', field: f, aggregate: g[f], expected: accts[f] }); // vs the sum of account totals
    }
    for (const r of q(`SELECT c.id FROM entries c LEFT JOIN entries a ON a.id = c.corrects_id
      WHERE c.kind='CORRECTION' AND (a.id IS NULL OR a.kind <> 'ADD' OR a.account_id <> c.account_id)`)) drifts.push({ kind: 'BAD_CORRECTION_LINK', entryId: r.id });
    for (const r of q(`SELECT a.id, a.units, -SUM(c.units) corrected FROM entries a JOIN entries c ON c.corrects_id = a.id GROUP BY a.id HAVING -SUM(c.units) > a.units`)) {
      drifts.push({ kind: 'OVER_CORRECTED', entryId: r.id, units: r.units, corrected: r.corrected });
    }
    return { ok: drifts.length === 0, drifts };
  }

  /** LOCAL measurement of one operation: statements, batches, rows changed (incl. trigger writes, excl. index entries). */
  measure(fn) {
    const tc = () => this.db.prepare('SELECT total_changes() n').get().n;
    const s0 = this.m.statements; const b0 = this.m.batches; const c0 = tc();
    const result = fn();
    return { result, statements: this.m.statements - s0, batches: this.m.batches - b0, rowsChanged: tc() - c0 };
  }
}
