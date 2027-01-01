// Counting without an account (#202, ADR-003): adds a number to the shared total once, and takes it back once. Nothing here knows
// who sent it: no cookie, account or address is read, and a request that holds anything else is refused.
import { respond } from '../submissions/accept.mjs';
import { SubmissionError } from '../submissions/errors.mjs';
import { readText } from '../submissions/request.mjs';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const CODE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i; // a random UUID, so that two can't be linked
const SETTINGS = ['MAX_UNITS', 'RETRY_FOR', 'CODE_SLACK', 'CODE_KEPT', 'DAY_CEILING', 'MAX_BODY_BYTES', 'CLEAR_ROWS', 'CLEAR_STEPS'];

const FIND = 'SELECT units, undone, expires_at FROM additions WHERE code = ?';
// The ceiling is checked in the statement that adds, so that several at once can't go over it together. What was taken back counts too. As the
// ends are rounded up, a number counts towards it for 24 to 25 hours.
const ADD = `INSERT INTO additions (code, units, month, period, expires_at) SELECT ?, CAST(? AS INTEGER), ?, (SELECT period_id FROM period_cohort), CAST(? AS INTEGER)
  WHERE (SELECT coalesce(sum(units), 0) FROM additions WHERE expires_at > ?) + ? <= ?`;
const TAKE_BACK = 'UPDATE additions SET undone = 1 WHERE code = ? AND undone = 0 AND expires_at > ?';
const CLEAR = 'DELETE FROM additions WHERE code IN (SELECT code FROM additions WHERE expires_at <= ? LIMIT ?)';

/** Every value is [TBD], so each one must be given: times in milliseconds, all of them whole numbers. */
function check(settings = {}) {
  for (const name of Object.keys(settings)) if (!SETTINGS.includes(name)) throw new Error(`unknown setting: ${name}`);
  for (const name of SETTINGS) if (!Number.isSafeInteger(settings[name]) || settings[name] < 1) throw new Error(`${name} is [TBD]`);
  // The age of a try is in whole minutes, rounded down, and a request takes a while.
  if (settings.CODE_SLACK < 5 * MINUTE) throw new Error('CODE_SLACK must be at least 5 minutes');
  // A retry must meet its code or be refused for its age, and the ceiling is worked out from the codes of 24 hours.
  if (settings.CODE_KEPT < Math.max(settings.RETRY_FOR + settings.CODE_SLACK, DAY)) throw new Error('CODE_KEPT must be at least RETRY_FOR + CODE_SLACK, and 24 hours');
  return settings;
}

function need(ok) {
  if (!ok) throw new SubmissionError('VALIDATION_FAILED');
}

/** The body, if it holds a code and as many fields as are known. Each of the others is checked where it is used, so there is no room for one more. */
function parse(text, count) {
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    need(false);
  }
  need(body !== null && typeof body === 'object' && !Array.isArray(body));
  need(Object.keys(body).length === count);
  need(typeof body.code === 'string' && CODE.test(body.code));
  return body;
}

async function hash(code) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code.toLowerCase())));
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const answer = (status, outcome, { units, undone }) => ({ status, outcome, body: { units, undone: Boolean(undone) } });

/**
 * db, clock, log: as for createSubmissionHandler. Gives { add, undo, clean }. add: { code, units, tried_for }, the last in whole minutes
 * since the phone first tried to send it. undo: { code }. clean(): removes ended codes, at most CLEAR_ROWS times CLEAR_STEPS of them.
 */
export function createAdditions({ db, clock, log, settings }) {
  const { MAX_UNITS, RETRY_FOR, CODE_KEPT, DAY_CEILING, MAX_BODY_BYTES, CLEAR_ROWS, CLEAR_STEPS } = check(settings);

  /** The first answer again, for a code that is known. */
  async function known(code, units) {
    const [row] = await db.all(FIND, code);
    if (row && row.units !== units) throw new SubmissionError('OP_CONFLICT');
    return row && answer(200, 'REPLAYED', row);
  }

  return {
    add: respond('addition', log, async (request) => {
      const { code: given, units, tried_for: triedFor } = parse(await readText(request, MAX_BODY_BYTES), 3);
      need(Number.isInteger(units) && units >= 1 && units <= MAX_UNITS);
      need(Number.isSafeInteger(triedFor) && triedFor >= 0);
      const code = await hash(given);
      const before = await known(code, units);
      if (before) return before;
      // Its code can have ended, so nobody can tell whether it was counted. The person decides.
      if (triedFor > RETRY_FOR / MINUTE) throw new SubmissionError('OP_TOO_OLD');

      const now = clock();
      try {
        await db.batch([[ADD, code, units, new Date(now).toISOString().slice(0, 7), Math.ceil((now + CODE_KEPT) / HOUR) * HOUR, now + CODE_KEPT - DAY, units, DAY_CEILING]]);
      } catch (error) {
        if (!/ADDITION_KNOWN/.test(error.message)) throw error;
        const winner = await known(code, units); // another request saved it in between
        if (winner) return winner;
        throw new SubmissionError('STORAGE_TRANSIENT');
      }
      // With a full ceiling nothing was added, unless another request had just saved it: so the answer is what is stored.
      const [row] = await db.all(FIND, code);
      if (!row) throw new SubmissionError('DAY_FULL');
      if (row.units !== units) throw new SubmissionError('OP_CONFLICT');
      return answer(201, 'ADDED', row);
    }),

    undo: respond('undo', log, async (request) => {
      const code = await hash(parse(await readText(request, MAX_BODY_BYTES), 1).code);
      const now = clock();
      await db.batch([[TAKE_BACK, code, now]]);
      const [row] = await db.all(FIND, code);
      if (!row || row.expires_at <= now) throw new SubmissionError('UNDO_ENDED');
      return answer(200, 'UNDONE', row);
    }),

    async clean() {
      const now = clock();
      for (let step = 0; step < CLEAR_STEPS; step += 1) {
        await db.batch([[CLEAR, now, CLEAR_ROWS]]);
        if (!(await db.all('SELECT 1 FROM additions WHERE expires_at <= ? LIMIT 1', now)).length) return;
      }
    },
  };
}
