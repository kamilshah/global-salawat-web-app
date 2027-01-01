// What an operator does about a report (#165 part 6). Each is a row in the main database, which does it (migrations/0021_measures.sql), and
// then an entry in the journal, which a restore doesn't touch. Without the journal it is done all the same, and the timer notes it later.
import { SubmissionError } from '../submissions/errors.mjs';

/** What can be done, and whether it lasts until it is lifted. */
export const KINDS = { GROUP_ABOUT: { lasts: true }, GROUP_NAME: { lasts: false }, GROUP_HIDDEN: { lasts: true }, ACCOUNT_SUSPENDED: { lasts: true }, ACCOUNT_NAME: { lasts: true } };
export const isOfGroup = (kind) => kind.startsWith('GROUP_');
const KEPT = 90 * 86_400_000; // after it has ended; a test value, as for reports (G-094)
const LASTING = Object.keys(KINDS).filter((kind) => KINDS[kind].lasts).map((kind) => `'${kind}'`).join(', ');
const column = (kind) => (isOfGroup(kind) ? 'group_id' : 'account_id');
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

const need = (ok, code) => { if (!ok) throw new SubmissionError(code); };

/**
 * db, journal: the two databases. handOver(id): so that an account is the only owner of no group. stopped(error): logs that the journal can't be written now.
 * take({ kind, target, why }): target is the id of a group or an account. lift({ id, why }). tryToNoteAll(): writes what the journal doesn't hold yet; it never throws.
 * ofDeleted(group, why): the statement that tells everybody in a group why it is deleted. again(): once after a restore, before anybody can use the app. clean(): what is no longer needed.
 */
export function createMeasures({ db, journal, clock, handOver, stopped }) {
  const find = async (where, ...values) => (await db.all(`SELECT * FROM measures WHERE ${where}`, ...values))[0];

  async function noteAll() {
    for (const m of await db.all('SELECT * FROM measures WHERE noted = 0 ORDER BY rowid')) {
      const entry = (action, day) => ['INSERT INTO measure_entries (measure_id, action, target, month) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', m.id, action, m.group_id ?? m.account_id, day.slice(0, 7)];
      await journal.batch([entry(m.kind, m.day), ...(m.lifted_day ? [entry('LIFTED', m.lifted_day)] : [])]);
      await db.batch([['UPDATE measures SET noted = 1 WHERE id = ? AND lifted_day IS ?', m.id, m.lifted_day]]); // it can have been lifted meanwhile
    }
  }

  const tryToNoteAll = () => noteAll().catch(stopped);

  // The same reason is also right for a try that is sent again.
  async function take({ kind, target, why }) {
    const id = crypto.randomUUID().replaceAll('-', '');
    await db.batch([[`INSERT INTO measures (id, kind, ${column(kind)}, day, why) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`, id, kind, target, utcDay(clock()), why]]);
    need((await find(`kind = ? AND ${column(kind)} = ? AND lifted_day IS NULL`, kind, target))?.why === why, 'MEASURE_TAKEN');
    await tryToNoteAll();
  }

  async function lift({ id, why }) {
    await db.batch([[`UPDATE measures SET lifted_day = ?, lifted_why = ?, noted = 0 WHERE id = ? AND lifted_day IS NULL AND kind IN (${LASTING})`, utcDay(clock()), why, id]]);
    const now = await find('id = ?', id);
    need(now && KINDS[now.kind].lasts, 'NOT_FOUND');
    need(now.lifted_why === why, 'MEASURE_TAKEN');
    await tryToNoteAll();
  }

  const ofDeleted = (group, why) => [`INSERT INTO measures (id, kind, account_id, day, why)
    SELECT lower(hex(randomblob(16))), 'ACCOUNT_GROUP_DELETED', account_id, ?, ? FROM group_members WHERE group_id = ?`, utcDay(clock()), why, group];

  /** The last month of which the app may no longer hold what ended in it. */
  const goneBy = () => utcDay(clock() - KEPT).slice(0, 7);

  // In the order in which it was done. What ended so long ago that the app has let go of it is left alone, as the person may have a new name since.
  async function again() {
    const entries = await journal.all('SELECT measure_id AS id, action, target, month FROM measure_entries ORDER BY rowid');
    const lifted = new Map(entries.filter((e) => e.action === 'LIFTED').map((e) => [e.id, e.month]));
    for (const { id, action: kind, target, month } of entries.filter((e) => e.action !== 'LIFTED')) {
      const end = lifted.get(id);
      const [there] = await db.all(`SELECT 1 FROM ${isOfGroup(kind) ? 'groups' : 'accounts'} WHERE id = ? AND state = 'ACTIVE'`, target);
      if (!there || (end <= goneBy() && !await find('id = ?', id))) continue;
      if (kind === 'ACCOUNT_SUSPENDED') await handOver(target);
      await db.batch([
        [`INSERT INTO measures (id, kind, ${column(kind)}, day, noted) VALUES (?, ?, ?, ?, 1) ON CONFLICT DO NOTHING`, id, kind, target, `${month}-01`],
        ...(end ? [['UPDATE measures SET lifted_day = ? WHERE id = ? AND lifted_day IS NULL', `${end}-01`, id]] : []),
      ]);
    }
  }

  // An entry goes only once the app doesn't hold the measure and its month is long over, so that a copy from before is never without it.
  async function clean() {
    await db.batch([[`DELETE FROM measures WHERE noted = 1 AND (lifted_day <= ? OR (kind NOT IN (${LASTING}) AND day <= ?))`, utcDay(clock() - KEPT), utcDay(clock() - KEPT)]]);
    const held = new Set((await db.all('SELECT id FROM measures')).map(({ id }) => id));
    const old = await journal.all('SELECT measure_id AS id FROM measure_entries GROUP BY measure_id HAVING max(month) < ?', goneBy());
    for (const { id } of old.filter((e) => !held.has(e.id))) await journal.batch([['DELETE FROM measure_entries WHERE measure_id = ?', id]]);
  }

  return { take, lift, ofDeleted, tryToNoteAll, again, clean };
}
