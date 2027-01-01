// GET /v1/me/totals, /v1/me/history and /v1/me/entries: what the signed-in account has counted (ADR-002; #96). They only read, and
// take no account id. An entry shows what is left of it. No answer lists corrections or gives their number, time, id or amount.
import { respond, signedIn, zoneHistory } from './accept.mjs';
import { SubmissionError } from './errors.mjs';
import { localDate, zoneIn } from './time.mjs';

// One statement, so a save in between cannot make the lifetime and the days disagree.
const TOTALS = `SELECT NULL AS local_date, lifetime_units AS units FROM account_counters WHERE account_id = ?
  UNION ALL
  SELECT attributed_local_date, sum(units) FROM ledger WHERE account_id = ? AND attributed_local_date BETWEEN ? AND ? GROUP BY attributed_local_date
  ORDER BY local_date`;
const ENTRIES = `SELECT public_id, source, accepted_at, attributed_local_date, late_attribution,
  units + (SELECT coalesce(sum(units), 0) FROM ledger WHERE corrected_submission_id = entry.id) AS units, group_id,
  (SELECT name FROM groups JOIN group_members ON group_id = groups.id WHERE groups.id = entry.group_id AND group_members.account_id = entry.account_id
    AND NOT EXISTS (SELECT 1 FROM measures WHERE group_id = groups.id AND kind = 'GROUP_HIDDEN' AND lifted_day IS NULL)) AS group_name
  FROM ledger AS entry WHERE account_id = ? AND kind = 'ADD' AND attributed_local_date = ? ORDER BY accepted_at DESC, id DESC`;

function need(ok) {
  if (!ok) throw new SubmissionError('VALIDATION_FAILED');
}

/** The parameters, each named at most once, and each a real date in the month. Nothing is adjusted to fit. */
function dates(request, names, month) {
  const query = [...new URL(request.url).searchParams];
  need(query.every(([name]) => names.includes(name)) && new Set(query.map(([name]) => name)).size === query.length);
  for (const [, date] of query) {
    const ms = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date) : NaN;
    need(!Number.isNaN(ms) && new Date(ms).toISOString().startsWith(date) && date.startsWith(month));
  }
  return Object.fromEntries(query);
}

/** Signs in, then reads for the account and its current month: the Gregorian month of the server's time in its zone now. */
const reader = (event, { db, clock, principal, log }, read) => respond(event, log, async (request) => {
  const { id, zone } = await signedIn(db, principal, request);
  const history = await zoneHistory(db, id);
  const now = clock();
  const today = localDate(now, zoneIn(zone, history)(now));
  return { status: 200, outcome: 'READ', body: await read(db, request, id, { now, today, month: today.slice(0, 7) }) };
});

/**
 * Takes the same services as createSubmissionHandler. today and now tell the app which day it is, so that it never has to
 * trust the clock of the device (#106). A day with no entries is left out; a day whose entries were all corrected to nothing is there, with 0.
 */
export const createTotalsHandler = (services) => reader('totals', services, async (db, request, accountId, { now, today, month }) => {
  const { from = `${month}-01`, to = `${month}-31` } = dates(request, ['from', 'to'], month);
  need(from <= to);
  const rows = await db.all(TOTALS, accountId, accountId, from, to);
  const lifetime = rows.find((row) => row.local_date === null);
  if (!lifetime) throw new Error('COUNTER_MISSING');
  return { today, now: new Date(now).toISOString(), lifetime_units: lifetime.units, days: rows.filter((row) => row !== lifetime) };
});

/** Each day there ever was, for a copy that the person keeps (#165 Q1). */
export const createHistoryHandler = (services) => reader('history', services, async (db, request, accountId) => {
  dates(request, [], '');
  const rows = await db.all(TOTALS, accountId, accountId, '0000-01-01', '9999-12-31');
  return { lifetime_units: rows.find((row) => row.local_date === null).units, days: rows.filter((row) => row.local_date !== null) };
});

export const createEntriesHandler = (services) => reader('entries', services, async (db, request, accountId, { month }) => {
  const { date } = dates(request, ['date'], month);
  need(date !== undefined);
  const rows = await db.all(ENTRIES, accountId, date);
  return { entries: rows.map((row) => ({
    submission_id: row.public_id, units: row.units, source: row.source, accepted_at: new Date(row.accepted_at).toISOString(),
    attributed_local_date: row.attributed_local_date, late_attribution: Boolean(row.late_attribution),
    group: row.group_id && { name: row.group_name }, // no name if they have left it
  })) };
});
