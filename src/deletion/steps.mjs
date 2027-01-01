// Deleting an account or a group in steps, each of which is stored whole or not at all, so that it can stop anywhere and be gone on with
// (#120; #57 TD-10). What must never happen is refused by the database itself: migrations/0006_delete_account.sql,
// and for groups (#134) migrations/0010_delete_group.sql.
import { createMeasures } from '../operator/measures.mjs';

const WAITING = "SELECT id, 1 AS is_group FROM groups WHERE state = 'DELETING' UNION ALL SELECT id, 0 FROM accounts WHERE state = 'DELETING' ORDER BY 2 DESC, 1";
const BY_ACCOUNT = ['operation_keys', 'sessions', 'adult_confirmations', 'consents', 'timezone_history', 'account_counters'];
/** Where each kind is kept, and its entries in the journal. */
const ACCOUNT = { table: 'accounts', entries: 'deletion_entries', key: 'account_id' };
const GROUP = { table: 'groups', entries: 'group_deletion_entries', key: 'group_id' };
const ONLY_OWNER_OF = `SELECT m.group_id AS id FROM group_members m JOIN groups g ON g.id = m.group_id WHERE m.account_id = ? AND m.role = 'OWNER' AND g.state = 'ACTIVE'
  AND NOT EXISTS (SELECT 1 FROM group_members o WHERE o.group_id = m.group_id AND o.role = 'OWNER' AND o.account_id <> m.account_id)`;
/** How long somebody who took their consent back has to agree again, before their account goes (#165 Q1). */
export const DAYS_TO_AGREE_AGAIN = 14;
const TAKEN_BACK = 'SELECT account_id FROM consents GROUP BY account_id HAVING count(*) = count(withdrawn_at) AND max(withdrawn_at) <= ?';

/**
 * db, journal: the two databases, as from localDatabase. rows: how many ledger rows leave in one piece. It is [TBD], so it must be given.
 * begin(id): the account takes nothing more and is signed out everywhere. goOn(id): the rest, from wherever it stopped; gives 'DELETED',
 * or 'ACTIVE' if nobody asked for it. tryToGoOn(id): the same, but it never throws and gives 'STOPPED' if it can't be finished now.
 * goOnAll(): that for every deletion that is waiting, and first begins that of everybody who took their consent back long enough ago. standing(ref): how it is with the account of a reference: 'DELETED', 'STOPPED', or
 * null if it isn't being deleted. beginGroup(id, owner, month, first): the group is gone for everybody, if that account is its owner, after the statements of first; goOnGroup and
 * tryToGoOnGroup are as for an account. deleteAgain(): once after a restore, before anybody can use the app; gives how many it deleted.
 * measures: what an operator has done (see operator/measures.mjs), which the journal keeps through a restore too.
 */
export function createDeletion({ db, journal, clock, log, rows }) {
  if (!Number.isSafeInteger(rows) || rows < 1) throw new Error('DELETE_CHUNK_ROWS is [TBD]');

  const thisMonth = () => new Date(clock()).toISOString().slice(0, 7);
  const begin = (id, month = thisMonth()) => db.batch([
    ["UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = ? WHERE id = ? AND state = 'ACTIVE'", month, id],
    ['DELETE FROM sessions WHERE account_id = ?', id],
  ]);

  /** Gives how it is with it, and first makes sure that the journal has a deletion that has begun. */
  async function enter({ table, entries, key }, id) {
    const [found] = await db.all(`SELECT state, deletion_month, entry_stored FROM ${table} WHERE id = ?`, id);
    if (found?.state === 'DELETING' && !found.entry_stored) {
      const find = async () => (await journal.all(`SELECT 1 FROM ${entries} WHERE ${key} = ?`, id)).length === 1;
      // One of an earlier month, from before a restore, is as good, and the journal lets nothing be changed.
      if (!await find()) await journal.batch([[`INSERT INTO ${entries} (${key}, deletion_month) VALUES (?, ?) ON CONFLICT DO NOTHING`, id, found.deletion_month]]);
      if (!await find()) throw new Error('JOURNAL_ENTRY_MISSING');
      await db.batch([[`UPDATE ${table} SET entry_stored = 1 WHERE id = ?`, id]]);
    }
    return found ? found.state : 'DELETED';
  }

  async function goOn(id) {
    const state = await enter(ACCOUNT, id);
    if (state !== 'DELETING') return state;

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

  // Nobody sees the group from here on: the database takes its members and links away in the same statement.
  const beginGroup = (id, owner = null, month = thisMonth(), first = []) => db.batch([...first, [`UPDATE groups SET state = 'DELETING', deletion_month = ? WHERE id = ? AND state = 'ACTIVE'
    AND (? IS NULL OR EXISTS (SELECT 1 FROM group_members WHERE group_id = groups.id AND account_id = ? AND role = 'OWNER'))`, month, id, owner, owner]]);

  async function goOnGroup(id) {
    const state = await enter(GROUP, id);
    if (state !== 'DELETING') return state;
    // What was counted stays with the people. The database moves its units inside the group's counter.
    while ((await db.all('SELECT 1 FROM ledger WHERE group_id = ? LIMIT 1', id)).length) {
      await db.batch([['UPDATE ledger SET group_id = NULL WHERE id IN (SELECT id FROM ledger WHERE group_id = ? LIMIT ?)', id, rows]]);
    }
    await db.batch([['DELETE FROM group_counters WHERE group_id = ?', id], ['DELETE FROM groups WHERE id = ?', id]]); // the database leaves the marker
    return 'DELETED';
  }

  /** Only the fixed names of the database are logged, as any other text could hold details. */
  const stoppedAt = (event) => (error) => {
    log({ event, outcome: 'STOPPED', ...(/^[A-Z_]+$/.test(error.message) && { reason: error.message }) });
    return 'STOPPED';
  };
  const stopped = stoppedAt('deletion-waiting');
  const orStopped = (work) => (id) => work(id).then((outcome) => { log({ event: 'deletion-waiting', outcome }); return outcome; }, stopped);
  const [tryToGoOn, tryToGoOnGroup] = [orStopped(goOn), orStopped(goOnGroup)];

  const measures = createMeasures({ db, journal, clock, handOver, stopped: stoppedAt('measures-waiting') });

  /** All in one piece, and each statement asks again, so that whoever agrees just before keeps everything. A group that is only theirs goes too (G-095). */
  const beginTakenBack = (id, before, month = thisMonth()) => db.batch([
    [`UPDATE groups SET state = 'DELETING', deletion_month = ? WHERE id IN (${ONLY_OWNER_OF}) AND ? IN (${TAKEN_BACK})`, month, id, id, before],
    [`UPDATE accounts SET state = 'DELETING', deletion_reason = 'USER', deletion_month = ? WHERE id = ? AND state = 'ACTIVE' AND id IN (${TAKEN_BACK})`, month, id, before],
    ["DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE id = ? AND state = 'DELETING')", id],
  ]);

  async function goOnAll() {
    const unread = (error) => { stopped(error); return null; };
    const before = clock() - DAYS_TO_AGREE_AGAIN * 86_400_000;
    const due = await db.all(`SELECT id FROM accounts WHERE state = 'ACTIVE' AND id IN (${TAKEN_BACK}) ORDER BY id`, before).catch(unread);
    for (const { id } of due ?? []) await beginTakenBack(id, before).catch(stopped);
    const waiting = due && await db.all(WAITING).catch(unread);
    if (!waiting) return;
    for (const { id, is_group: isGroup } of waiting) await (isGroup ? tryToGoOnGroup : tryToGoOn)(id);
    await measures.tryToNoteAll();
  }

  async function standing(ref) {
    const [waiting] = await db.all("SELECT id FROM accounts WHERE ref = ? AND state = 'DELETING'", ref);
    if (waiting) return tryToGoOn(waiting.id);
    const [gone] = await db.all('SELECT 1 FROM deleted_accounts WHERE ref = ?', ref);
    return gone ? 'DELETED' : null;
  }

  /** So that no group in use is without an owner: the member who joined first gets it, or it goes too if nobody stays.
   * If that one is deleted again too, their own turn hands it on. */
  async function handOver(id) {
    for (const { id: group } of await db.all(ONLY_OWNER_OF, id)) {
      const [heir] = await db.all('SELECT account_id AS id FROM group_members WHERE group_id = ? AND account_id <> ? ORDER BY joined_day, ref LIMIT 1', group, id);
      if (heir) await db.batch([["UPDATE group_members SET role = 'OWNER' WHERE group_id = ? AND account_id = ?", group, heir.id]]);
      else { await beginGroup(group); await goOnGroup(group); }
    }
  }

  // A backup from before a deletion holds the person again. Only the journal, which is not restored with it, knows better.
  // Unlike the others it throws, as the app must not open with somebody in it who was told that they are deleted.
  async function deleteAgain() {
    const again = async ({ table, entries, key }) => {
      const there = new Set((await db.all(`SELECT id FROM ${table}`)).map(({ id }) => id));
      return (await journal.all(`SELECT ${key} AS id, deletion_month AS month FROM ${entries} ORDER BY 1`)).map((entry) => ({ ...entry, there: there.has(entry.id) }));
    };
    let count = 0;
    await db.batch([['DELETE FROM group_invitations']]); // some of them were withdrawn since, and nobody knows which
    for (const { id, month, there } of await again(GROUP)) {
      if (!there) { // so that a late repeat of its creation can't make it anew
        await db.batch([['INSERT INTO deleted_group_markers (id, deletion_month) VALUES (?, ?) ON CONFLICT DO NOTHING', id, month]]);
        continue;
      }
      await beginGroup(id, null, month);
      await goOnGroup(id);
      count += 1;
    }
    for (const { id, month, there } of await again(ACCOUNT)) {
      if (!there) continue;
      await handOver(id);
      await begin(id, month);
      await goOn(id);
      count += 1;
    }
    await measures.again();
    return count;
  }

  return { begin, goOn, tryToGoOn, goOnAll, standing, beginGroup, goOnGroup, tryToGoOnGroup, deleteAgain, measures };
}
