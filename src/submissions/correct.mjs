// POST /v1/corrections: takes units off one of the account's own submissions, exactly once (ADR-002 TD-06; #96).
import { answer, findKey, replay, respond, save, signedIn } from './accept.mjs';
import { loadConfig } from './config.mjs';
import { SubmissionError } from './errors.mjs';
import { parseCorrection, readText, validateCorrection } from './request.mjs';

// Id and account are looked up together, so another account's submission looks the same as one that does not exist.
const FIND_ORIGINAL = `SELECT id, source, group_id, effective_at, occurred_local_date, attributed_local_date, attributed_month, late_attribution,
  units + (SELECT coalesce(sum(units), 0) FROM ledger WHERE corrected_submission_id = original.id) AS units_left
  FROM ledger AS original WHERE public_id = ? AND account_id = ? AND kind = 'ADD'`;
const FIND_EARLIER = `SELECT c.public_id, c.units, c.accepted_at, c.attributed_local_date, c.late_attribution, original.public_id AS original_public_id
  FROM ledger AS c JOIN ledger AS original ON original.id = c.corrected_submission_id WHERE c.account_id = ? AND c.op_id = ? AND c.kind = 'CORRECTION'`;
const INSERT_LEDGER = `INSERT INTO ledger (public_id, account_id, op_id, salawat_type_id, kind, units, source, group_id, accepted_at, effective_at,
  occurred_local_date, attributed_local_date, attributed_month, late_attribution, corrected_submission_id)
  VALUES (?, ?, ?, 1, 'CORRECTION', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

/** Takes the same settings and services as createSubmissionHandler. isOpen(month) must answer directly, not with a promise. */
export function createCorrectionHandler({ db, clock, principal, settings, log, isOpen = () => true, newId = () => crypto.randomUUID() }) {
  const config = loadConfig(settings);
  const findEarlier = async (accountId, op) => (await db.all(FIND_EARLIER, accountId, op.opId))[0];

  /** The answer for a correction that is already stored, whether or not its key is live (#96 C-1), or null. */
  function repeat(earlier, op) {
    if (!earlier) return null;
    if (earlier.original_public_id !== op.originalId || earlier.units !== -op.body.units) throw new SubmissionError('OP_CONFLICT');
    return answer(200, earlier);
  }

  return respond('correction', log, async (request) => {
    const { id: accountId } = await signedIn(db, principal, request);
    const op = await parseCorrection(await readText(request, config.MAX_BODY_BYTES));
    // What is left is read first. If this same correction is saved meanwhile, it is then found as the key or as the earlier one,
    // and is not taken for less that is left.
    const [original] = await db.all(FIND_ORIGINAL, op.originalId, accountId);
    const key = await findKey(db, accountId, op.opId);
    const earlier = await findEarlier(accountId, op);

    // One time for the whole decision, read after every read and just before the save (#96 C-2).
    const now = clock();
    const known = replay(key, op.payloadHash, now);
    if (known) return known;
    const units = validateCorrection(op, config);
    const repeated = repeat(earlier, op);
    if (repeated) return repeated;
    if (!original) throw new SubmissionError('NOT_FOUND');
    if (!isOpen(original.attributed_month)) throw new SubmissionError('MONTH_CLOSED');
    if (units > original.units_left) throw new SubmissionError('LIMIT_EXCEEDED');

    const publicId = newId();
    try {
      await save(db, { accountId, op, now, config, publicId },
        [INSERT_LEDGER, publicId, accountId, op.opId, -units, original.source, original.group_id, now, original.effective_at, original.occurred_local_date,
          original.attributed_local_date, original.attributed_month, original.late_attribution, original.id]);
    } catch (error) {
      const [refused] = /LEDGER_LIVE_DUPLICATE|CORRECTION_REPEATED|CORRECTION_TOO_LARGE|CORRECTION_ORIGINAL/.exec(error.message) ?? [];
      if (!refused || (refused === 'CORRECTION_ORIGINAL' && original.group_id === null)) throw error;
      // Another request was saved first, or the group of the count has just been deleted. If it was this same correction, the answer is that of a retry.
      const winner = replay(await findKey(db, accountId, op.opId), op.payloadHash, now) ?? repeat(await findEarlier(accountId, op), op);
      if (!winner) throw new SubmissionError(refused === 'CORRECTION_TOO_LARGE' ? 'LIMIT_EXCEEDED' : 'STORAGE_TRANSIENT');
      return winner;
    }
    return answer(201, { ...original, public_id: publicId, accepted_at: now });
  });
}
