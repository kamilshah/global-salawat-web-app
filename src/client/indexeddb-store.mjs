// The store for createCounter in the browser's own database (ADR-002 TD-15; #101 scope 7).
import { NotSavedError } from './errors.mjs';

const RECORDS = 'counts';

/** One record for each account: { account, items }. Each update is one transaction, so other tabs wait for it. */
export function indexedDbStore({ name = 'global-salawat', factory = globalThis.indexedDB } = {}) {
  let opening = null;

  function open() {
    opening ??= new Promise((resolve, reject) => {
      const request = factory.open(name, 1);
      request.onupgradeneeded = () => { request.result.createObjectStore(RECORDS, { keyPath: 'account' }); };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        // The connection ends if the storage is cleared or removed. The next update opens it again.
        db.onclose = () => { opening = null; };
        db.onversionchange = () => { opening = null; db.close(); };
        resolve(db);
      };
    });
    opening.catch(() => { opening = null; });
    return opening;
  }

  /**
   * One transaction: what ask(records) reads is given to work(found, records), and what that returns comes back once all is on
   * the disk. An error of work itself is passed on as it is; every other failure is a NotSavedError.
   */
  async function transact(mode, ask, work) {
    let own = null;
    try {
      const db = await open();
      return await new Promise((resolve, reject) => {
        // strict: "complete" comes only when the data is on the disk, not just handed to the system.
        const tx = db.transaction(RECORDS, mode, { durability: 'strict' });
        const records = tx.objectStore(RECORDS);
        const read = ask(records);
        let result;
        read.onsuccess = () => {
          try {
            result = work(read.result, records);
          } catch (error) {
            own = error;
            tx.abort();
          }
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(own ?? tx.error);
      });
    } catch (cause) {
      throw own ?? new NotSavedError({ cause });
    }
  }

  return {
    update: (account, change) => transact('readwrite', (records) => records.get(account), (found, records) => {
      const items = found?.items ?? [];
      const result = change(items);
      try {
        if (items.length) records.put({ account, items });
        else records.delete(account);
      } catch (cause) {
        throw new NotSavedError({ cause });
      }
      return result;
    }),
    /** Whether another account has something here. Not which one, and not how much. */
    hasOthers: (account) => transact('readonly', (records) => records.getAllKeys(), (accounts) => accounts.some((a) => a !== account)),
    /** Removes what every other account has here. Only for a person who chose that. */
    clearOthers: (account) => transact('readwrite', (records) => records.getAllKeys(), (accounts, records) => { for (const a of accounts) if (a !== account) records.delete(a); }),
  };
}
