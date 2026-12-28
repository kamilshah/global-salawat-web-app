import { useCallback, useEffect, useRef, useState } from 'react';
import { EndedError, SignedOutError, readTotals } from './api.mjs';
import { untilNextDay } from './days.mjs';

const LOADING = { state: 'loading' };
const LOOK = 1000; // how often to look whether the device slept
const SLEPT = 5000;
const AGAIN = 5000; // after a failure

/**
 * The totals of the person: { state: 'loading' | 'failed' | 'ready', totals }. They are read again when the app is looked at
 * again, is back online, wakes up, or when the day ends in the zone of the account. If that fails, no old number is left.
 * signedOut: the server said that this account is not signed in here any more; the last word on it, also while reading again.
 * ended: it said that the account is being deleted, or is 'deleted'.
 */
export function useTotals({ account, zone }) {
  const [shown, setShown] = useState(LOADING);
  const latest = useRef(0);
  const read = useCallback(async () => {
    const turn = latest.current += 1;
    const next = await readTotals(account).then((totals) => ({ state: 'ready', totals, signedOut: false }), (error) => ({ state: 'failed', ...(error instanceof SignedOutError && { signedOut: true }), ...(error instanceof EndedError && { ended: error.deleted ? 'deleted' : 'deleting' }) }));
    if (turn === latest.current) setShown(({ signedOut }) => ({ signedOut, ...next }));
  }, [account]);
  /** For when the old numbers may be of another day: they are taken away first. */
  const readAfresh = useCallback(() => { setShown(({ signedOut }) => ({ signedOut, ...LOADING })); return read(); }, [read]);

  useEffect(() => {
    readAfresh();
    const seen = () => { if (document.visibilityState === 'visible') readAfresh(); };
    const restored = (event) => { if (event.persisted) readAfresh(); };
    // Timers can stand still while a device sleeps, but its clock goes on. The clock is used only to notice that.
    let [clock, timer] = [Date.now(), performance.now()];
    const watch = setInterval(() => {
      const [c, t] = [Date.now(), performance.now()];
      const slept = Math.abs((c - clock) - (t - timer)) > SLEPT || t - timer > LOOK + SLEPT;
      [clock, timer] = [c, t];
      if (slept && document.visibilityState === 'visible') readAfresh(); // a hidden page has slow timers, which looks like sleep
    }, LOOK);
    document.addEventListener('visibilitychange', seen);
    addEventListener('pageshow', restored);
    addEventListener('online', read);
    return () => {
      latest.current += 1;
      clearInterval(watch);
      document.removeEventListener('visibilitychange', seen);
      removeEventListener('pageshow', restored);
      removeEventListener('online', read);
    };
  }, [read, readAfresh]);

  const now = shown.totals?.now;
  useEffect(() => {
    if (now === undefined) return undefined;
    const end = setTimeout(readAfresh, untilNextDay(now, zone) + 50);
    return () => clearTimeout(end);
  }, [now, zone, readAfresh]);

  useEffect(() => {
    if (shown.state !== 'failed' || shown.signedOut) return undefined; // signed out: when the app is looked at again
    const again = setTimeout(() => { if (document.visibilityState === 'visible') read(); }, AGAIN);
    return () => clearTimeout(again);
  }, [shown, read]);

  return { ...shown, read, readAfresh };
}
