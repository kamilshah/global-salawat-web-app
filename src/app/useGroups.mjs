import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Something about groups, read when the screen opens and again when the app is looked at again or is back online: { state: 'loading' |
 * 'failed' | 'ready', data, readAgain, refresh }. After a failure, data is what was read before, if anything. refresh() leaves what is shown until the answer is there, and gives what was read, if anything. read(): asks the server. onFail(): the totals can then tell whether the person is signed out.
 */
export function useFresh(read, onFail) {
  const [shown, setShown] = useState({ state: 'loading' });
  const latest = useRef(0);
  const look = useCallback(async () => {
    const turn = latest.current += 1;
    const next = await read().then((data) => ({ state: 'ready', data }), () => ({ state: 'failed' }));
    if (turn !== latest.current) return;
    setShown((old) => ({ data: old.data, ...next }));
    if (next.state === 'failed') onFail();
    return next.data;
  }, [read, onFail]);
  useEffect(() => {
    look();
    const seen = () => { if (document.visibilityState === 'visible') look(); };
    document.addEventListener('visibilitychange', seen);
    addEventListener('online', look);
    return () => { latest.current += 1; document.removeEventListener('visibilitychange', seen); removeEventListener('online', look); };
  }, [look]);
  const readAgain = useCallback(() => { setShown((old) => ({ ...old, state: 'loading' })); return look(); }, [look]);
  return { ...shown, readAgain, refresh: look };
}
