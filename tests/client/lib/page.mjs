// The page that chromium.mjs opens. ?part= says what to do; the results go back to the test as [name, error or null].
import { createCounter } from '../../../src/client/counter.mjs';
import { NotSavedError } from '../../../src/client/errors.mjs';
import { indexedDbStore } from '../../../src/client/indexeddb-store.mjs';
import { CONTRACT, fails, same } from './store-contract.mjs';

const MINUTE = 60_000;
const settings = { MAX_OP_AGE: 600 * MINUTE, MAX_UNITS_PER_OP: 1000, REMIND_AFTER: 300 * MINUTE, FIRST_WAIT: 1000, LONGEST_WAIT: MINUTE };
const counter = (store = indexedDbStore()) => createCounter({ store, account: 'ref-1', clock: () => Date.now(), dateOf: (ms) => new Date(ms).toISOString().slice(0, 10), settings });
const wait = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
/** Shows every transaction that run() starts to look(). */
async function spying(look, run) {
  const { transaction } = IDBDatabase.prototype;
  IDBDatabase.prototype.transaction = function spy(...args) { const tx = transaction.apply(this, args); look(tx); return tx; };
  try { return await run(); } finally { IDBDatabase.prototype.transaction = transaction; }
}
const taps = async (n) => { const app = counter(); for (let i = 0; i < n; i += 1) await app.tap(); };

const PARTS = {
  contract: Object.fromEntries(Object.entries(CONTRACT).map(([name, run], i) => [name, () => {
    const open = async () => indexedDbStore({ name: `contract-${i}` });
    return run({ make: open, again: open });
  }])),
  first: {
    'without storage nothing is reported as counted': async () => {
      await fails(counter(indexedDbStore({ factory: null })).tap(), NotSavedError);
      await fails(counter(indexedDbStore({ factory: { open() { throw new DOMException('blocked', 'SecurityError'); } } })).tap(), NotSavedError);
    },
    'an opening that fails later is reported as not saved': async () => {
      (await wait(indexedDB.open('newer', 2))).close(); // the browser refuses to open it as version 1, and says so later
      const late = new Promise((_, reject) => { setTimeout(() => reject(new Error('no report')), 3000); });
      late.catch(() => {});
      await fails(Promise.race([counter(indexedDbStore({ name: 'newer' })).tap(), late]), NotSavedError);
    },
    'a write that fails at its very end is reported as not saved': async () => {
      const store = indexedDbStore({ name: 'late' });
      await spying(function abortLate(tx) {
        const { objectStore } = tx;
        tx.objectStore = (name) => Object.assign(objectStore.call(tx, name), { put(value) { IDBObjectStore.prototype.put.call(this, value).onsuccess = () => tx.abort(); } });
      }, () => fails(counter(store).tap(), NotSavedError));
      same((await counter(store).tap()).notSubmitted, 1);
    },
    'after a failure or a lost connection the storage is opened again': async () => {
      let broken = true;
      const app = counter(indexedDbStore({ name: 'again', factory: { open(...args) { if (broken) throw new DOMException('no', 'UnknownError'); return indexedDB.open(...args); } } }));
      await fails(app.tap(), NotSavedError);
      broken = false;
      let db;
      await spying((tx) => { db = tx.db; }, () => app.tap());
      db.close(); // as when the browser ends the connection itself
      db.dispatchEvent(new Event('close'));
      same((await app.tap()).notSubmitted, 2);
    },
    'two tabs counting at once lose nothing': async () => {
      const tabs = [1, 2].map(() => Object.assign(document.createElement('iframe'), { src: '/page?part=tab' }));
      const done = Promise.all(tabs.map((tab) => new Promise((resolve) => { addEventListener('message', (e) => { if (e.source === tab.contentWindow) resolve(); }); })));
      document.body.append(...tabs);
      await done;
      same((await counter().view()).notSubmitted, 50);
    },
    'only the named fields are stored, one record for each account': async () => {
      const db = await wait(indexedDB.open('global-salawat'));
      const records = await wait(db.transaction('counts').objectStore('counts').getAll());
      same(records.map((r) => [Object.keys(r).sort(), Object.keys(r.items[0]).sort()]), [[['account', 'items'], ['claimedAt', 'groupId', 'localDate', 'opId', 'reason', 'source', 'state', 'units']]]);
      db.close();
    },
    'a write is asked to be safely on disk before it is reported': async () => {
      const seen = [];
      await spying((tx) => { seen.push([tx.mode, tx.durability]); }, () => counter().submit());
      same(seen, [['readwrite', 'strict']]);
    },
  },
  second: {
    'what was counted is there after the browser was killed': async () => {
      const view = await counter().view();
      same([view.notSubmitted, view.waiting, view.items.length], [0, 50, 1]);
    },
    'what other accounts left is noticed and can be removed, and one\u2019s own stays': async () => {
      const store = indexedDbStore({ name: 'others' });
      const put = (account) => store.update(account, (items) => { items.push({ units: 1 }); });
      await put('me');
      same(await store.hasOthers('me'), false);
      await put('one');
      await put('two');
      same([await store.hasOthers('me'), await store.hasOthers('one')], [true, true]);
      await store.clearOthers('me');
      same([await store.hasOthers('me'), await store.hasOthers('one')], [false, true]);
      same(await store.update('me', (items) => items.length), 1);
    },
    'if the browser clears the storage while the app is open, the app goes on with nothing held': async () => {
      const app = counter();
      await app.view();
      await wait(indexedDB.deleteDatabase('global-salawat'));
      same([(await app.tap()).notSubmitted, (await app.view()).waiting], [1, 0]);
    },
  },
};

const part = new URLSearchParams(location.search).get('part');
if (part === 'tab') {
  await taps(25);
  parent.postMessage('done', location.origin);
} else {
  const results = [];
  for (const [name, run] of Object.entries(PARTS[part])) results.push([name, await run().then(() => null, (e) => String(e?.stack ?? e))]);
  await fetch('/result', { method: 'POST', body: JSON.stringify(results) });
}
