import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createCounter } from '../client/counter.mjs';
import { NotSavedError } from '../client/errors.mjs';
import { indexedDbStore } from '../client/indexeddb-store.mjs';
import { sendTo } from './api.mjs';
import { dateIn } from './days.mjs';

const LOOK_AT_AGE = 60_000;

/** For counting with an account. onSaved(): the server has saved something new. */
export function useCounter({ account, zone, settings }, onSaved) {
  const counter = useMemo(() => createCounter({ store: indexedDbStore(), account, settings, clock: () => Date.now(), dateOf: dateIn(zone), send: sendTo('/v1/submissions', account), online: () => navigator.onLine }), [account, zone, settings]);
  return useDevice(counter, onSaved);
}

/**
 * What the device holds (src/client/counter.mjs or tally.mjs), for the screens. view is null while it is not known.
 * notSaved: the device could not store or read; sending; stopped: why sending stopped, as sync() says.
 * sync() gives how sending ended, as the counter says, or null if the device could not store or read.
 * act(work): does work(counter), shows the result, then sends what is waiting. Gives whether the device stored it.
 */
export function useDevice(counter, onSaved) {
  const [shown, setShown] = useState({ view: null, notSaved: false, sending: false, stopped: null });
  const show = useCallback((change) => setShown((old) => ({ ...old, ...change })), []);
  const again = useRef(0);
  const running = useRef(false);
  const askedAgain = useRef(false);
  const failed = useRef(false); // the device could not store or read, so sending may have stopped half way

  const sync = useCallback(async () => {
    clearTimeout(again.current);
    const run = counter.sync(); // while one is under way this only tells it to look once more
    if (running.current) { askedAgain.current = true; return run.catch(() => null); }
    running.current = true;
    askedAgain.current = false;
    show({ sending: true });
    try {
      const { saved, stopped, wait, view } = await run;
      show({ view, stopped, sending: false });
      if (saved?.length) onSaved();
      // Asked again just as it was stopping, such as back online while it ended as offline: that must not be lost.
      const soon = stopped && askedAgain.current;
      if (soon || wait !== null) again.current = setTimeout(sync, soon ? 0 : wait);
      return { stopped, view };
    } catch (error) {
      if (!(error instanceof NotSavedError)) throw error;
      failed.current = true;
      show({ view: null, notSaved: true, sending: false });
      return null;
    } finally {
      running.current = false;
    }
  }, [counter, show, onSaved]);

  const act = useCallback(async (work) => {
    try {
      show({ view: await work(counter), notSaved: false });
    } catch (error) {
      if (!(error instanceof NotSavedError)) throw error;
      failed.current = true;
      show({ view: null, notSaved: true });
      return false;
    }
    if (failed.current) { failed.current = false; sync(); }
    return true;
  }, [counter, show, sync]);
  const look = useCallback(async () => {
    const read = await act((c) => c.view());
    if (read) sync();
    return read;
  }, [act, sync]);

  useEffect(() => {
    look();
    const seen = () => { if (document.visibilityState === 'visible') look(); };
    const online = () => { show({ stopped: null }); sync(); };
    const offline = () => show({ stopped: 'offline' });
    const ages = setInterval(() => act((c) => c.view()), LOOK_AT_AGE);
    document.addEventListener('visibilitychange', seen);
    addEventListener('online', online);
    addEventListener('offline', offline);
    return () => {
      clearInterval(ages);
      clearTimeout(again.current);
      document.removeEventListener('visibilitychange', seen);
      removeEventListener('online', online);
      removeEventListener('offline', offline);
    };
  }, [look, act, sync, show]);

  return { ...shown, act, look, sync, newForm: useCallback(() => counter.form(), [counter]) };
}
