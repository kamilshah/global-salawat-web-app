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

  return {
    async update(account, change) {
      let own = null; // an error of change() itself, which is passed on as it is
      try {
        const db = await open();
        return await new Promise((resolve, reject) => {
          // strict: "complete" comes only when the data is on the disk, not just handed to the system.
          const tx = db.transaction(RECORDS, 'readwrite', { durability: 'strict' });
          const records = tx.objectStore(RECORDS);
          const read = records.get(account);
          let result;
          read.onsuccess = () => {
            const items = read.result?.items ?? [];
            try {
              result = change(items);
            } catch (error) {
              own = error;
              tx.abort();
              return;
            }
            try {
              // Copied now: what the caller does with the result later must not depend on when the write ends.
              result = structuredClone(result);
              if (items.length) records.put({ account, items });
              else records.delete(account);
            } catch (error) {
              reject(error);
              tx.abort();
            }
          };
          tx.oncomplete = () => resolve(result);
          tx.onabort = () => reject(own ?? tx.error);
        });
      } catch (cause) {
        throw own ?? new NotSavedError({ cause });
      }
    },
  };
}
