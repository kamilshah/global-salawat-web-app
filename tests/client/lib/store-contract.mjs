// What every store for the counter must do (#101 scope 7). Runs in Node and, unchanged, in a real browser page, so it
// uses nothing from Node. Each test gets make(): a store on an empty device, and again(): the same device, opened once more.
import { NotSavedError } from '../../../src/client/errors.mjs';

export function same(actual, expected, what = '') {
  const [a, b] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== b) throw new Error(`${what} expected ${b}, got ${a}`);
}
export async function fails(promise, type) {
  const error = await promise.then(() => null, (e) => e);
  if (!(error instanceof type)) throw new Error(`expected ${type.name}, got ${error ?? 'no error'}`);
  return error;
}
const read = (store, account = 'ref-1') => store.update(account, (items) => items);
const push = (value, account = 'ref-1') => (store) => store.update(account, (items) => { items.push({ value }); });

export const CONTRACT = {
  'a new account has nothing, and what is stored is still there when opened again': async ({ make, again }) => {
    const store = await make();
    same(await read(store), []);
    await push(1)(store);
    await push(2)(store);
    same(await read(store), [{ value: 1 }, { value: 2 }]);
    same(await read(await again()), [{ value: 1 }, { value: 2 }]);
  },
  'update gives back what the change returned, and stores items that were changed in place': async ({ make }) => {
    const store = await make();
    await push(1)(store);
    same(await store.update('ref-1', (items) => { items[0].value = 5; return { told: items.length }; }), { told: 1 });
    same(await read(store), [{ value: 5 }]);
    await store.update('ref-1', (items) => { items.length = 0; });
    same(await read(store), []);
  },
  'changes made at the same time, from two openings, are all kept': async ({ make, again }) => {
    const [one, two] = [await make(), await again()];
    const add = (store) => store.update('ref-1', (items) => { if (!items.length) items.push({ value: 0 }); items[0].value += 1; });
    await Promise.all(Array.from({ length: 40 }, (_, i) => add(i % 2 ? one : two)));
    same(await read(one), [{ value: 40 }]);
  },
  'a change that throws stores nothing and passes its own error on': async ({ make }) => {
    const store = await make();
    await push(1)(store);
    const error = await fails(store.update('ref-1', (items) => { items.push({ value: 2 }); throw new RangeError('own'); }), RangeError);
    same([error.message, await read(store)], ['own', [{ value: 1 }]]);
  },
  'accounts are kept apart': async ({ make }) => {
    const store = await make();
    await push(1)(store);
    await push(2, 'ref-2')(store);
    await store.update('ref-2', (items) => { items.length = 0; });
    same([await read(store), await read(store, 'ref-2')], [[{ value: 1 }], []]);
  },
  'what cannot be stored is reported as not saved, and nothing is changed': async ({ make }) => {
    const store = await make();
    await push(1)(store);
    await fails(store.update('ref-1', (items) => { items.push({ value: () => {} }); }), NotSavedError);
    same(await read(store), [{ value: 1 }]);
  },
};
