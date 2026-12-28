// Deleting an account in steps, each of which is stored whole or not at all, so that it can stop anywhere and be gone on with
// (#120; #57 TD-10). What must never happen is refused by the database itself: migrations/0006_delete_account.sql.
const WAITING = "SELECT id FROM accounts WHERE state = 'DELETING' ORDER BY id";
const BY_ACCOUNT = ['operation_keys', 'sessions', 'adult_confirmations', 'timezone_history', 'account_counters'];

/**
 * db, journal: the two databases, as from localDatabase. rows: how many ledger rows leave in one piece. It is [TBD], so it must be given.
 * begin(id): the account takes nothing more and is signed out everywhere. goOn(id): the rest, from wherever it stopped; gives 'DELETED',
 * or 'ACTIVE' if nobody asked for it. goOnAll(): the same for every deletion that is waiting; it never throws.
 */
export function createDeletion({ db, journal, clock, log, rows }) {
  if (!Number.isSafeInteger(rows) || rows < 1) throw new Error('DELETE_CHUNK_ROWS is [TBD]');

  const begin = (id) => db.batch([
    ["UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = ? WHERE id = ? AND state = 'ACTIVE'", new Date(clock()).toISOString().slice(0, 7), id],
    ['DELETE FROM sessions WHERE account_id = ?', id],
  ]);

  async function goOn(id) {
    const [account] = await db.all('SELECT state, deletion_month, entry_stored FROM accounts WHERE id = ?', id);
    if (!account) return 'DELETED';
    if (account.state !== 'DELETING') return 'ACTIVE';

    if (!account.entry_stored) {
      await journal.batch([['INSERT INTO deletion_entries (account_id, deletion_month) VALUES (?, ?) ON CONFLICT DO NOTHING', id, account.deletion_month]]);
      const [entry] = await journal.all('SELECT 1 FROM deletion_entries WHERE account_id = ?', id);
      if (!entry) throw new Error('JOURNAL_ENTRY_MISSING');
      await db.batch([['UPDATE accounts SET entry_stored = 1 WHERE id = ?', id]]);
    }

    // The newest first, so that a correction never stays behind without its submission.
    while ((await db.all('SELECT 1 FROM ledger WHERE account_id = ? LIMIT 1', id)).length) {
      await db.batch([['DELETE FROM ledger WHERE id IN (SELECT id FROM ledger WHERE account_id = ? ORDER BY id DESC LIMIT ?)', id, rows]]);
    }

    await db.batch([
      ['DELETE FROM started_sign_ups WHERE sub IN (SELECT sub FROM sign_in_identities WHERE account_id = ?)', id],
      ['DELETE FROM sign_in_identities WHERE account_id = ?', id],
      ...BY_ACCOUNT.map((table) => [`DELETE FROM ${table} WHERE account_id = ?`, id]),
      ['DELETE FROM accounts WHERE id = ?', id], // the database leaves the marker
    ]);
    return 'DELETED';
  }

  async function goOnAll() {
    // Only the fixed names of the database are logged, as any other text could hold details.
    const tell = (outcome, reason) => log({ event: 'deletion-waiting', outcome, ...(/^[A-Z_]+$/.test(reason) && { reason }) });
    const stopped = (error) => tell('STOPPED', error.message);
    const waiting = await db.all(WAITING).catch((error) => { stopped(error); return []; });
    for (const { id } of waiting) await goOn(id).then(tell, stopped);
  }

  return { begin, goOn, goOnAll };
}
