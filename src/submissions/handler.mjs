// POST /v1/submissions: accepts one submission exactly once while its key is live (ADR-002 TD-03, TD-04; #84).
// There are no rate limits, cookies or real sign-in here, so this must not be exposed to a network.
import { StorageBusyError } from '../db/local.mjs';
import { loadConfig } from './config.mjs';
import { ERRORS, SubmissionError } from './errors.mjs';
import { parseSubmission, readText, validateSubmission } from './request.mjs';
import { attribute } from './time.mjs';

const DELETE_EXPIRED_KEY = 'DELETE FROM operation_keys WHERE account_id = ? AND op_id = ? AND expires_at <= ?';
const INSERT_LEDGER = `INSERT INTO ledger (public_id, account_id, op_id, salawat_type_id, kind, units, source, accepted_at, effective_at,
  occurred_local_date, attributed_local_date, attributed_month, late_attribution) VALUES (?, ?, ?, 1, 'ADD', ?, ?, ?, ?, ?, ?, ?, ?)`;
// Copied from the ledger row, so a replay can never disagree with what was counted.
const INSERT_KEY = `INSERT INTO operation_keys (account_id, op_id, payload_hash, submission_id, public_id, accepted_at, attributed_local_date,
  attributed_month, late_attribution, expires_at)
  SELECT account_id, op_id, ?, id, public_id, accepted_at, attributed_local_date, attributed_month, late_attribution, ? FROM ledger WHERE public_id = ?`;
const FIND_KEY = `SELECT payload_hash, public_id, accepted_at, attributed_local_date, late_attribution, expires_at
  FROM operation_keys WHERE account_id = ? AND op_id = ?`;

/** The response body. It holds public_id, never ledger.id, which would show how many others took part. */
const describe = (publicId, acceptedAt, localDate, late) => ({
  submission_id: publicId, accepted_at: new Date(acceptedAt).toISOString(), attributed_local_date: localDate, late_attribution: Boolean(late),
});

/**
 * db: { all, batch } as in src/db/local.mjs. clock(): UTC milliseconds. principal(request): { accountId } or null.
 * settings: see config.mjs. log(entry): receives the outcome only. isOpen, newId: see time.mjs and below.
 */
export function createSubmissionHandler({ db, clock, principal, settings, log, isOpen, newId = () => crypto.randomUUID() }) {
  const config = loadConfig(settings);

  /** The answer for an op whose key is live at `now`, or null. */
  function replay(key, payloadHash, now) {
    if (!key || key.expires_at <= now) return null;
    if (key.payload_hash !== payloadHash) throw new SubmissionError('OP_CONFLICT');
    return { status: 200, outcome: 'REPLAYED', body: describe(key.public_id, key.accepted_at, key.attributed_local_date, key.late_attribution) };
  }

  async function accept(request) {
    const accountId = (await principal(request))?.accountId;
    const [account] = accountId ? await db.all('SELECT zone FROM accounts WHERE id = ?', accountId) : [];
    if (!account) throw new SubmissionError('UNAUTHENTICATED');

    const op = await parseSubmission(await readText(request, config.MAX_BODY_BYTES));
    const [key] = await db.all(FIND_KEY, accountId, op.opId);
    const history = await db.all('SELECT zone, effective_from AS effectiveFrom FROM timezone_history WHERE account_id = ?', accountId);

    // One time for the whole decision, read after every read and just before the save (#83 Q-2).
    const now = clock();
    const known = replay(key, op.payloadHash, now);
    if (known) return known;
    const { units, source, claimedAt, sentAt } = validateSubmission(op, config);
    const when = attribute({ claimedAt, sentAt, now, creationZone: account.zone, history, config, isOpen });

    const publicId = newId();
    try {
      await db.batch([
        [DELETE_EXPIRED_KEY, accountId, op.opId, now],
        [INSERT_LEDGER, publicId, accountId, op.opId, units, source, now, when.effectiveAt, when.occurredLocalDate, when.attributedLocalDate, when.attributedMonth, Number(when.lateAttribution)],
        [INSERT_KEY, op.payloadHash, now + config.KEY_RETENTION, publicId],
      ]);
    } catch (error) {
      if (!error.message.includes('LEDGER_LIVE_DUPLICATE')) throw error;
      // Another request saved this op first. It was refused against `now`, so it is looked up at the same time.
      const [winner] = await db.all(FIND_KEY, accountId, op.opId);
      const answer = replay(winner, op.payloadHash, now);
      if (!answer) throw new SubmissionError('STORAGE_TRANSIENT');
      return answer;
    }
    return { status: 201, outcome: 'ACCEPTED', body: describe(publicId, now, when.attributedLocalDate, when.lateAttribution) };
  }

  function refuse(error) {
    const code = error instanceof SubmissionError ? error.code : error instanceof StorageBusyError ? 'STORAGE_TRANSIENT' : 'INTERNAL';
    const { status, retryable, message } = ERRORS[code];
    // Only the fixed names raised by the database triggers are logged. Any other error text could hold details.
    const reason = code === 'INTERNAL' && /^[A-Z_]+$/.test(error?.message) ? { reason: error.message } : {};
    return { status, outcome: code, body: { code, retryable, message }, ...reason };
  }

  return async function handle(request) {
    const { status, body, outcome, reason } = await accept(request).catch(refuse);
    log({ event: 'submission', status, outcome, ...(reason && { reason }) });
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  };
}
