// GET /v1/total: the public number, or null before the first one (#121 scope 4; #57 §9). Anybody may ask, and everybody gets the
// same answer: it looks at no cookie, and nothing in it tells when the number changed or what it was made of.
import { respond } from '../submissions/accept.mjs';
import { SubmissionError } from '../submissions/errors.mjs';

/** settings.TOTAL_MAX_AGE: the seconds for which an answer may be kept. Fixed, as a countdown would tell when the next batch comes. */
export function createPublicTotalHandler({ db, log, settings = {} }) {
  for (const name of Object.keys(settings)) if (name !== 'TOTAL_MAX_AGE') throw new Error(`unknown setting: ${name}`);
  const { TOTAL_MAX_AGE: seconds } = settings;
  if (!Number.isSafeInteger(seconds) || seconds < 0) throw new Error('TOTAL_MAX_AGE is [TBD]');

  return respond('total', log, async (request) => {
    if (new URL(request.url).search) throw new SubmissionError('VALIDATION_FAILED');
    const [{ published_units: total }] = await db.all('SELECT published_units FROM publication_basis');
    const etag = `"${total ?? 'none'}"`;
    const same = request.headers.get('if-none-match') === etag;
    return { status: same ? 304 : 200, outcome: 'READ', body: same ? null : { total }, headers: { 'cache-control': `public, max-age=${seconds}`, etag } };
  });
}
