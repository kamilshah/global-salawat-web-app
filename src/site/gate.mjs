// The lock in front of the private test site (T-2 on tracker #3): one code for everybody who tests. A browser that gave it is let in
// for at least the 10 weeks of a pilot. A new code locks everybody out at once.
import { hashToken, readCookie, setCookie } from '../signin/cookies.mjs';
import { readText } from '../submissions/request.mjs';
import { open, seal } from './seal.mjs';

const DAY = 86_400_000;
const LASTS = 70 * DAY; // 10 weeks
// The cookie goes with every request, and holds when it ends. So ends are rounded up to 4 weeks, and all who enter in the same 4 weeks hold the
// same cookie: nobody can be told apart by it.
const BLOCK = 28 * DAY;
const SHORTEST = 22; // characters of 6 bits: more than 128 bits in a code that was made at random

/** code: a secret of the site. Without one that is long enough nobody is let in. */
export function createGate({ code, clock }) {
  const works = typeof code === 'string' && code.length >= SHORTEST;
  return {
    async letsIn(request) {
      const until = works ? await open(code, 'gate', readCookie(request, 'gate')) : null;
      return until !== null && clock() < Number(until);
    },
    /** The cookie for a request that brings the right code, or null. */
    async enter(request) {
      const given = new URLSearchParams(await readText(request, 1000).catch(() => '')).get('code')?.trim() ?? '';
      // Compared as hashes, so that the time it takes says nothing of the code.
      if (!works || await hashToken(given) !== await hashToken(code)) return null;
      const now = clock();
      const end = Math.ceil((now + LASTS) / BLOCK) * BLOCK;
      return setCookie('gate', await seal(code, 'gate', String(end)), Math.floor((end - now) / 1000));
    },
  };
}
