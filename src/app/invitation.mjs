// The invitation that this tab was opened with (#134 scope 4). Whoever has the link can join, so it is taken out of the address bar as
// soon as it is read, and kept in this tab only: until it is used, turned down, or the person it was for has gone.
import { useEffect, useState } from 'react';

const KEY = 'global-salawat-invitation';
const NONE = { token: null, waiting: false };
let held = NONE;
let opened = false; // the app was opened with it just now, so it is for whoever is signed in
const listeners = new Set();

function keep(next) {
  held = next;
  try { if (next.token) sessionStorage.setItem(KEY, JSON.stringify(next)); else sessionStorage.removeItem(KEY); } catch { /* then it lasts until the page is left */ }
}
/** '#join.<token>' becomes '#join'. */
function take() {
  const [, token] = /^#join\.(.+)$/.exec(location.hash) ?? [];
  if (!token) return;
  history.replaceState(null, '', '#join');
  keep({ token, waiting: false });
  opened = true;
  for (const listen of listeners) listen(token);
}
try { held = JSON.parse(sessionStorage.getItem(KEY)) ?? NONE; } catch { /* nothing is kept */ }
take();
addEventListener('hashchange', take); // before any screen looks at the address

export const dropInvitation = () => keep(NONE);
/** When the app opens and the person who was here has gone. */
export const dropOldInvitation = () => { if (!opened) dropInvitation(); };
/** The person has to sign in first. */
export const awaitSignIn = () => { if (held.token) keep({ ...held, waiting: true }); };
/** Whether an invitation has waited for the person who has just signed in. True only once. */
export function invitationWaited() {
  const { waiting } = held;
  if (waiting) keep({ ...held, waiting: false });
  return waiting;
}
/** The token of the invitation, or null. A new one is told at once; that it is dropped is not, as the screen still has something to say. */
export function useInvitation() {
  const [token, setToken] = useState(held.token);
  useEffect(() => { listeners.add(setToken); return () => { listeners.delete(setToken); }; }, []);
  return token;
}
