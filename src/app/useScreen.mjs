import { useEffect, useMemo, useRef, useState } from 'react';
import { isDate } from './days.mjs';

/** '#history' is { name: 'history' }, '#day/2027-02-01' is { name: 'history', date: '2027-02-01' }, anything unknown is Home. */
const read = (hash, screens) => {
  const [name, date] = hash.slice(1).split('/');
  if (name === 'day' && isDate(date)) return { name: 'history', date };
  return { name: Object.hasOwn(screens, name) ? name : 'home' };
};

/** The screen named in the address, so that the browser's back button works. The title and the focus move with it. */
export function useScreen(screens, titleOf) {
  const [hash, setHash] = useState(() => location.hash);
  const screen = useMemo(() => read(hash, screens), [hash, screens]);
  const heading = useRef(null);
  const moved = useRef(false);
  useEffect(() => {
    const change = () => { moved.current = true; setHash(location.hash); };
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    document.title = `${titleOf(screen)} · Global Salawat`;
    if (moved.current) { scrollTo(0, 0); heading.current?.focus(); } // not when the app opens: the reader starts at the top
  }, [screen, titleOf]);
  return { screen, heading };
}
