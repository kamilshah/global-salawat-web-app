import { useEffect, useRef, useState } from 'react';

const here = (screens) => { const name = location.hash.slice(1); return Object.hasOwn(screens, name) ? name : 'home'; };

/** The screen named in the address, so that the browser's back button works. The title and the focus move with it. */
export function useScreen(screens) {
  const [name, setName] = useState(() => here(screens));
  const heading = useRef(null);
  const moved = useRef(false);
  useEffect(() => {
    const change = () => { moved.current = true; setName(here(screens)); };
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, [screens]);
  useEffect(() => {
    document.title = `${screens[name].title} · Global Salawat`;
    if (moved.current) { scrollTo(0, 0); heading.current?.focus(); } // not when the app opens: the reader starts at the top
  }, [name, screens]);
  return { name, heading };
}
