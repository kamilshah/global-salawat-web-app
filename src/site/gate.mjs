// The lock in front of the private test site (T-2 on tracker #3): one code for everybody who tests. A browser that gave it is let in
// for some days. A new code locks everybody out at once.
import { hashToken, readCookie, setCookie } from '../signin/cookies.mjs';
import { readText } from '../submissions/request.mjs';
import { open, seal } from './seal.mjs';

const LASTS = 7 * 86_400_000;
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
      return setCookie('gate', await seal(code, 'gate', String(clock() + LASTS)), LASTS / 1000);
    },
  };
}
