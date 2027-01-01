// POST /v1/submissions: accepts one submission exactly once while its key is live (ADR-002 TD-03, TD-04; #84).
import { answer, findKey, replay, respond, save, signedIn, zoneHistory } from './accept.mjs';
import { loadConfig } from './config.mjs';
import { SubmissionError } from './errors.mjs';
import { parseSubmission, readText, validateSubmission } from './request.mjs';
import { attribute } from './time.mjs';

const INSERT_LEDGER = `INSERT INTO ledger (public_id, account_id, op_id, salawat_type_id, kind, units, source, group_id, accepted_at, effective_at,
  occurred_local_date, attributed_local_date, attributed_month, late_attribution) VALUES (?, ?, ?, 1, 'ADD', ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

/**
 * db: { all, batch } as in src/db/local.mjs. clock(): UTC milliseconds. principal(request): { accountId } or null.
 * settings: see config.mjs. isClosed(groupId): whether nothing new may be counted into it (#159). consented(accountId): whether anything new may be counted for this person (#165). log(entry): receives the outcome only. isOpen: see time.mjs. newId(): a random version 4 UUID.
 */
export function createSubmissionHandler({ db, clock, principal, settings, log, isOpen, isClosed = async () => false, consented = async () => true, newId = () => crypto.randomUUID() }) {
  const config = loadConfig(settings);

  return respond('submission', log, async (request) => {
    const { id: accountId, zone } = await signedIn(db, principal, request);
    const op = await parseSubmission(await readText(request, config.MAX_BODY_BYTES));
    const key = await findKey(db, accountId, op.opId);
    const history = await zoneHistory(db, accountId);

    const closed = typeof op.body.group_id === 'string' && await isClosed(op.body.group_id); // asked here, as the time is noted after every read
    const agreed = await consented(accountId);
    // One time for the whole decision, read after every read and just before the save (#83 Q-2).
    const now = clock();
    const known = replay(key, op.payloadHash, now);
    if (known) return known;
    if (!agreed) throw new SubmissionError('CONSENT_MISSING');
    const { units, source, groupId, claimedAt, sentAt } = validateSubmission(op, config);
    const when = attribute({ claimedAt, sentAt, now, creationZone: zone, history, config, isOpen });
    // Answered as for a group that the person is not in, so that the app offers to add it for them alone. A retry of a stored one is answered above.
    if (closed && groupId !== null) throw new SubmissionError('GROUP_MEMBERSHIP_INVALID');

    const publicId = newId();
    try {
      await save(db, { accountId, op, now, config, publicId },
        [INSERT_LEDGER, publicId, accountId, op.opId, units, source, groupId, now, when.effectiveAt, when.occurredLocalDate, when.attributedLocalDate, when.attributedMonth, Number(when.lateAttribution)]);
    } catch (error) {
      const [refused] = /LEDGER_LIVE_DUPLICATE|GROUP_MEMBERSHIP_INVALID|GROUP_DAILY_LIMIT/.exec(error.message) ?? [];
      if (!refused) throw error;
      // Another request can have saved this op first. It was refused against `now`, so it is looked up at the same time.
      const winner = replay(await findKey(db, accountId, op.opId), op.payloadHash, now);
      if (winner) return winner;
      if (refused === 'LEDGER_LIVE_DUPLICATE') throw new SubmissionError('STORAGE_TRANSIENT');
      // Only now is it sure that nothing of it is stored, so that the app may offer to add it for the person alone (#134).
      await signedIn(db, async () => ({ accountId }), request); // an account that is being deleted has left its groups, and is told that instead. Not counted again for the limit
      throw new SubmissionError(refused);
    }
    return answer(201, { public_id: publicId, accepted_at: now, attributed_local_date: when.attributedLocalDate, late_attribution: when.lateAttribution });
  });
}
