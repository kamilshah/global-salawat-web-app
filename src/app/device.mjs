// What this device keeps of a person besides their counts: which account it showed last, by the app's own reference. When
// that account is deleted on another device, the person is signed out here too, and only this tells whose counts have to go.
import { indexedDbStore } from '../client/indexeddb-store.mjs';

const LAST = 'global-salawat-account';

/** Null if there is none, or if the browser keeps nothing. */
export const lastAccount = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
/** Null forgets it, such as when the person signs out here. */
export const keepLast = (account) => { try { if (account) localStorage.setItem(LAST, account); else localStorage.removeItem(LAST); } catch { /* then it is not told */ } };

/** Where a person is in their own Khatam (#187). */
export const khatamStore = () => indexedDbStore({ name: 'global-salawat-khatam' });

/** Removes all counts and corrections of one account, and its place in the Khatam. Only once the server has said that it is deleted. Gives whether the device did it. */
export const clearDevice = (account) => Promise.all([indexedDbStore(), indexedDbStore({ name: 'global-salawat-corrections' }), khatamStore()]
  .map((store) => store.update(account, (items) => { items.length = 0; }))).then(() => true, () => false);
