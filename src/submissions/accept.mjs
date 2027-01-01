// What the routes share: sign-in, zones, the answer to a retry, the save, and refusals (ADR-002 TD-03).
// There are no rate limits, cookies or real sign-in here, so no route may be exposed to a network.
import { StorageBusyError } from '../db/local.mjs';
import { ERRORS, SubmissionError } from './errors.mjs';

const FIND_KEY = `SELECT payload_hash, public_id, accepted_at, attributed_local_date, late_attribution, expires_at
  FROM operation_keys WHERE account_id = ? AND op_id = ?`;
const DELETE_EXPIRED_KEY = 'DELETE FROM operation_keys WHERE account_id = ? AND op_id = ? AND expires_at <= ?';
// Copied from the ledger row, so a replay can never disagree with what was counted.
const INSERT_KEY = `INSERT INTO operation_keys (account_id, op_id, payload_hash, submission_id, public_id, accepted_at, attributed_local_date,
  attributed_month, late_attribution, expires_at)
  SELECT account_id, op_id, ?, id, public_id, accepted_at, attributed_local_date, attributed_month, late_attribution, ? FROM ledger WHERE public_id = ?`;

/** The signed-in account, as { id, zone }. */
export async function signedIn(db, principal, request) {
  const accountId = (await principal(request))?.accountId;
  const [account] = accountId ? await db.all('SELECT id, zone, state FROM accounts WHERE id = ?', accountId) : [];
  if (!account) throw new SubmissionError('UNAUTHENTICATED');
  if (account.state !== 'ACTIVE') throw new SubmissionError('ACCOUNT_DELETING'); // since the request was let in
  return account;
}

/** The zone changes of an account, for zoneIn in time.mjs. */
export const zoneHistory = (db, accountId) => db.all('SELECT zone, effective_from AS effectiveFrom FROM timezone_history WHERE account_id = ?', accountId);

export const findKey = async (db, accountId, opId) => (await db.all(FIND_KEY, accountId, opId))[0];

/** The answer for a stored row or key. The body holds public_id, never ledger.id, which would show how many others took part. */
export const answer = (status, row) => ({
  status,
  outcome: status === 201 ? 'ACCEPTED' : 'REPLAYED',
  body: { submission_id: row.public_id, accepted_at: new Date(row.accepted_at).toISOString(), attributed_local_date: row.attributed_local_date, late_attribution: Boolean(row.late_attribution) },
});

/** The answer for an op whose key is live at `now`, or null. */
export function replay(key, payloadHash, now) {
  if (!key || key.expires_at <= now) return null;
  if (key.payload_hash !== payloadHash) throw new SubmissionError('OP_CONFLICT');
  return answer(200, key);
}

/** Stores the ledger row and its key together, or neither. `insert` is the ledger statement, with its values. */
export const save = (db, { accountId, op, now, config, publicId }, insert) => db.batch([
  [DELETE_EXPIRED_KEY, accountId, op.opId, now],
  insert,
  [INSERT_KEY, op.payloadHash, now + config.KEY_RETENTION, publicId],
]);

function refuse(error) {
  const code = error instanceof SubmissionError ? error.code : error instanceof StorageBusyError ? 'STORAGE_TRANSIENT'
    : ['ACCOUNT_DELETING', 'GROUP_NEEDS_OWNER', 'CONSENT_MISSING', 'MEASURE_IN_FORCE', 'GROUP_HIDDEN', 'ACCOUNT_SUSPENDED'].includes(error?.message) ? error.message : 'INTERNAL'; // refused by the database itself
  const { status, retryable, message } = ERRORS[code];
  // Only the fixed names raised by the database triggers are logged. Any other error text could hold details.
  const reason = code === 'INTERNAL' && /^[A-Z_]+$/.test(error?.message) ? { reason: error.message } : {};
  return { status, outcome: code, body: { code, retryable, message }, ...reason };
}

/** Turns work(request), which returns or refuses, into a handler that logs only the outcome, under the name `event`. */
export const respond = (event, log, work) => async function handle(request) {
  const { status, body, outcome, reason, cookies = [], headers } = await work(request).catch(refuse);
  log({ event, status, outcome, ...(reason && { reason }) });
  const response = new Response(body && JSON.stringify(body), { status, headers: { ...(body && { 'content-type': 'application/json' }), 'cache-control': 'private, no-store', ...headers } });
  for (const cookie of cookies) response.headers.append('set-cookie', cookie);
  return response;
};
