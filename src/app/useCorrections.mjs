import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createCorrections } from '../client/corrections.mjs';
import { NotSavedError } from '../client/errors.mjs';
import { indexedDbStore } from '../client/indexeddb-store.mjs';
import { sendTo } from './api.mjs';

/**
 * Corrections (src/client/corrections.mjs), for the screens. items: those still unanswered, or null while that is not known.
 * notSaved: the device could not be read; trying: one is being sent; signIn: the server asks to sign in; answers: the
 * final answers since clear(). onAnswer() is called after each. retry() gives whether one was refused. held() gives what is
 * unanswered now, or null; drop() removes it and gives whether the device did.
 */
export function useCorrections(account, onAnswer) {
  // A store of its own, so that nothing here can touch the counts.
  const corrections = useMemo(() => createCorrections({ store: indexedDbStore({ name: 'global-salawat-corrections' }), account, send: sendTo('/v1/corrections', account), online: () => navigator.onLine }), [account]);
  const [shown, setShown] = useState({ items: null, notSaved: false, trying: false, signIn: false, answers: [] });
  const running = useRef(null);
  const again = useRef(false);

  const show = useCallback((change, answers = []) => {
    // The same one can be answered twice, if it was also sent again.
    setShown((old) => ({ ...old, ...change, answers: [...old.answers.filter((a) => answers.every((b) => b.item.opId !== a.item.opId)), ...answers] }));
    if (answers.length) onAnswer();
  }, [onAnswer]);

  const tryAll = useCallback(async () => {
    let refused = false;
    show({ trying: true });
    try {
      let held = true;
      while (again.current && held) { // asked again meanwhile, such as back online just as an attempt failed
        again.current = false;
        const { settled, signIn, items } = await corrections.retry();
        held = items.length > 0;
        refused ||= settled.some((a) => a.outcome === 'refused');
        show({ items, signIn, notSaved: false }, settled);
      }
    } catch (error) {
      if (!(error instanceof NotSavedError)) throw error;
      show({ items: null, notSaved: true });
    } finally {
      running.current = null;
      show({ trying: false });
    }
    return refused;
  }, [corrections, show]);
  const retry = useCallback(() => { again.current = true; running.current ??= tryAll(); return running.current; }, [tryAll]);
  const held = useCallback(() => corrections.list().catch(() => null), [corrections]);
  const drop = useCallback(() => corrections.clear().then(() => true, () => false), [corrections]);

  /** Gives 'offline', 'locked' or 'notStored' if it was not started. onStored() is called once it is on the device. */
  const start = useCallback(async (entry, units, onStored) => {
    try {
      const { item, outcome, code, items } = await corrections.start(entry, units, (stored) => { show({ items: stored, signIn: false, trying: true }); onStored(); });
      if (outcome === 'offline') return outcome;
      show({ items, signIn: outcome === 'signIn', trying: Boolean(running.current) }, outcome === 'saved' || outcome === 'refused' ? [{ item, outcome, code }] : []);
      return outcome;
    } catch (error) {
      if (!(error instanceof NotSavedError)) throw error;
      return 'notStored';
    }
  }, [corrections, show]);

  useEffect(() => {
    retry();
    const seen = () => { if (document.visibilityState === 'visible') retry(); };
    document.addEventListener('visibilitychange', seen);
    addEventListener('online', retry);
    return () => {
      document.removeEventListener('visibilitychange', seen);
      removeEventListener('online', retry);
    };
  }, [retry]);

  return { ...shown, start, retry, held, drop, clear: useCallback(() => setShown((old) => ({ ...old, answers: [] })), []) };
}
