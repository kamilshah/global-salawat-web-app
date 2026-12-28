// POST /v1/submissions: accepts one submission exactly once while its key is live (ADR-002 TD-03, TD-04; #84).
import { answer, findKey, replay, respond, save, signedIn } from './accept.mjs';
import { loadConfig } from './config.mjs';
import { SubmissionError } from './errors.mjs';
import { parseSubmission, readText, validateSubmission } from './request.mjs';
import { attribute } from './time.mjs';

const INSERT_LEDGER = `INSERT INTO ledger (public_id, account_id, op_id, salawat_type_id, kind, units, source, accepted_at, effective_at,
  occurred_local_date, attributed_local_date, attributed_month, late_attribution) VALUES (?, ?, ?, 1, 'ADD', ?, ?, ?, ?, ?, ?, ?, ?)`;

/**
 * db: { all, batch } as in src/db/local.mjs. clock(): UTC milliseconds. principal(request): { accountId } or null.
 * settings: see config.mjs. log(entry): receives the outcome only. isOpen: see time.mjs. newId(): a random version 4 UUID.
 */
export function createSubmissionHandler({ db, clock, principal, settings, log, isOpen, newId = () => crypto.randomUUID() }) {
  const config = loadConfig(settings);

  return respond('submission', log, async (request) => {
    const { id: accountId, zone } = await signedIn(db, principal, request);
    const op = await parseSubmission(await readText(request, config.MAX_BODY_BYTES));
    const key = await findKey(db, accountId, op.opId);
    const history = await db.all('SELECT zone, effective_from AS effectiveFrom FROM timezone_history WHERE account_id = ?', accountId);

    // One time for the whole decision, read after every read and just before the save (#83 Q-2).
    const now = clock();
    const known = replay(key, op.payloadHash, now);
    if (known) return known;
    const { units, source, claimedAt, sentAt } = validateSubmission(op, config);
    const when = attribute({ claimedAt, sentAt, now, creationZone: zone, history, config, isOpen });

    const publicId = newId();
    try {
      await save(db, { accountId, op, now, config, publicId },
        [INSERT_LEDGER, publicId, accountId, op.opId, units, source, now, when.effectiveAt, when.occurredLocalDate, when.attributedLocalDate, when.attributedMonth, Number(when.lateAttribution)]);
    } catch (error) {
      if (!error.message.includes('LEDGER_LIVE_DUPLICATE')) throw error;
      // Another request saved this op first. It was refused against `now`, so it is looked up at the same time.
      const winner = replay(await findKey(db, accountId, op.opId), op.payloadHash, now);
      if (!winner) throw new SubmissionError('STORAGE_TRANSIENT');
      return winner;
    }
    return answer(201, { public_id: publicId, accepted_at: now, attributed_local_date: when.attributedLocalDate, late_attribution: when.lateAttribution });
  });
}
