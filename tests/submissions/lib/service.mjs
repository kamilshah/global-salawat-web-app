// Runs the route handlers on a local SQLite database, not Cloudflare D1. Synthetic data only.
import { DatabaseSync } from 'node:sqlite';
import { localDatabase } from '../../../src/db/local.mjs';
import { migrate } from '../../../src/db/migrate.mjs';
import { createCorrectionHandler } from '../../../src/submissions/correct.mjs';
import { createSubmissionHandler } from '../../../src/submissions/handler.mjs';
import { createEntriesHandler, createTotalsHandler } from '../../../src/submissions/read.mjs';
import { MIGRATIONS, insert } from '../../db/lib/database.mjs';
import { TEST_VALUES } from './config.mjs';

export const NOW = Date.parse('2027-01-31T10:00:00.000Z');
export const MINUTE = 60_000;
export const op = (n) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;

/** Test-only stand-in for sign-in (E0). It trusts a header, so it must never be served. */
export const stubPrincipal = async (request) => {
  const accountId = request.headers.get('x-test-account');
  return accountId ? { accountId } : null;
};

export function openDatabase(path = ':memory:') {
  const sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA busy_timeout = 0');
  if (migrate(sqlite, MIGRATIONS).length) for (const id of ['acct-1', 'acct-2']) insert(sqlite, 'accounts', { id, zone: 'UTC', created_at: 0 });
  return sqlite;
}

export function service({ sqlite = openDatabase(), wrap = (db) => db, settings = {}, ...deps } = {}) {
  const clock = { now: NOW };
  const logs = [];
  const shared = {
    db: wrap(localDatabase(sqlite)), clock: () => clock.now, principal: stubPrincipal, settings: { ...TEST_VALUES, ...settings }, log: (entry) => logs.push(entry), ...deps,
  };
  const routes = { submissions: createSubmissionHandler(shared), corrections: createCorrectionHandler(shared), 'me/totals': createTotalsHandler(shared), 'me/entries': createEntriesHandler(shared) };
  async function call(route, { account = 'acct-1', query = '', ...init } = {}) {
    const response = await routes[route](new Request(`https://example.com/v1/${route}${query}`, { headers: account ? { 'x-test-account': account } : {}, ...init }));
    const text = await response.text();
    return { status: response.status, text, body: JSON.parse(text), headers: Object.fromEntries(response.headers) };
  }
  const post = (body, { account, to = 'submissions' } = {}) => call(to, { account, method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
  const totals = (query, account) => call('me/totals', { query, account });
  const entries = (date, account) => call('me/entries', { query: `?date=${date}`, account });
  /** Sends op number n, made `age` ms before it is sent. */
  const send = (n, { age = 0, account, ...change } = {}) => post({
    op_id: op(n), units: 3, source: 'TAP', claimed_occurred_at: new Date(clock.now - age).toISOString(), sent_at: new Date(clock.now).toISOString(), ...change,
  }, { account });
  /** Takes units off a submission, as op number n. */
  const correct = (n, submissionId, units, { account, ...change } = {}) => post({ op_id: op(n), submission_id: submissionId, units, ...change }, { account, to: 'corrections' });
  return { sqlite, clock, logs, call, post, send, correct, totals, entries };
}
