// A pretend device for the client modules. Synthetic data only.
import { createCounter } from '../../../src/client/counter.mjs';
import { NotSavedError } from '../../../src/client/errors.mjs';

export const NOW = Date.parse('2027-01-31T10:00:00.000Z');
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
// Test placeholders only. No value here is approved or proposed for real use.
export const SETTINGS = { MAX_OP_AGE: 600 * MINUTE, MAX_UNITS_PER_OP: 50, REMIND_AFTER: 300 * MINUTE, FIRST_WAIT: 1000, LONGEST_WAIT: 60_000 };

/** The same contract as the IndexedDB store, in memory. It outlives the app, as the real one does. */
export function memoryStore() {
  const records = new Map();
  const store = {
    broken: false,
    records,
    async update(account, change) {
      await null;
      if (store.broken) throw new NotSavedError();
      const items = structuredClone(records.get(account) ?? []);
      const result = change(items);
      if (!items.length) records.delete(account);
      else try { records.set(account, structuredClone(items)); } catch (cause) { throw new NotSavedError({ cause }); }
      return structuredClone(result);
    },
  };
  return store;
}

export const dateIn = (zone) => (instant) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);

/** open() starts the app on this device. What it stored earlier is still there. */
export function device({ store = memoryStore(), zone = 'UTC', settings = {}, ...rest } = {}) {
  const d = { store, clock: NOW, zone };
  let n = 0;
  d.open = (account = 'ref-1', more = {}) => createCounter({
    store, account, clock: () => d.clock, dateOf: (instant) => dateIn(d.zone)(instant), settings: { ...SETTINGS, ...settings },
    newId: () => `00000000-0000-4000-9000-${String(n += 1).padStart(12, '0')}`, ...rest, ...more,
  });
  d.held = (account = 'ref-1') => store.records.get(account) ?? [];
  return d;
}
