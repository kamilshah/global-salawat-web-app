// What a person counts, kept on the device until the server has saved it (ADR-002 TD-02, TD-15; #101). No screen here.
import { loadSettings } from './settings.mjs';

/**
 * An item: { opId, units, source, claimedAt, localDate, state, reason }. States:
 *   open      tapped, not submitted
 *   waiting   submitted, no attempt to send it has started. From here on opId, units, source and claimedAt never change
 *   expired   too old to send, and surely never counted. Final: it is never sent, whatever the clock says later
 */
const NEEDS_ATTENTION = ['expired'];

/**
 * store.update(account, change): reads the items of one account, lets change(items) alter them, stores them and gives back
 * what change returned, all in one transaction. It rejects with NotSavedError if that fails.
 * account: an opaque reference to the signed-in account. dateOf(ms): the local date in the zone of the account.
 */
export function createCounter({ store, account, clock, dateOf, settings, newId = () => crypto.randomUUID() }) {
  const config = loadSettings(settings);
  if (typeof account !== 'string' || !account) throw new Error('an account is needed');

  const newItem = (state, source, units, now) => ({ opId: newId(), units, source, claimedAt: now, localDate: dateOf(now), state, reason: null });
  const tooOld = (item, now) => now - item.claimedAt > config.MAX_OP_AGE;
  const units = (items, ...states) => items.filter((i) => states.includes(i.state)).reduce((sum, i) => sum + i.units, 0);

  function describe(items, now) {
    const open = items.filter((i) => i.state === 'open');
    const oldest = open.length ? Math.max(...open.map((i) => now - i.claimedAt)) : null;
    return {
      notSubmitted: units(items, 'open'),
      waiting: units(items, 'waiting'),
      needsAttention: units(items, ...NEEDS_ATTENTION),
      oldest,
      remind: oldest !== null && oldest >= config.REMIND_AFTER,
      items: items.map((i) => ({ ...i, canAddAgain: i.state === 'expired', canRemove: NEEDS_ATTENTION.includes(i.state) })),
    };
  }

  /** Every step first marks what has become too old, then does its work, in one transaction. Gives the new view. */
  const step = (work = () => {}) => store.update(account, (items) => {
    const now = clock();
    for (const item of items) if (['open', 'waiting'].includes(item.state) && tooOld(item, now)) item.state = 'expired';
    work(items, now);
    return describe(items, now);
  });

  const find = (items, opId, allowed) => items.findIndex((i) => i.opId === opId && describe([i], 0).items[0][allowed]);

  return {
    view: () => step(),
    tap: () => step((items, now) => {
      const today = dateOf(now);
      const current = items.findLast((i) => i.state === 'open' && i.localDate === today && i.units < config.MAX_UNITS_PER_OP);
      if (current) current.units += 1;
      else items.push(newItem('open', 'TAP', 1, now));
    }),
    takeOff: () => step((items) => {
      const at = items.findLastIndex((i) => i.state === 'open');
      if (at < 0) return;
      items[at].units -= 1;
      if (items[at].units === 0) items.splice(at, 1);
    }),
    submit: () => step((items) => {
      for (const item of items) if (item.state === 'open') item.state = 'waiting';
    }),
    /**
     * One form for one typed number. Until something is stored, the number can be changed. After that the form is used up:
     * the same number adds nothing, even if its entry has gone, and another number is an error.
     */
    form() {
      let stored = null;
      let turn = Promise.resolve();
      return {
        async add(value) {
          const text = String(value).trim();
          const number = /^\d+$/.test(text) ? Number(text) : 0;
          if (number < 1 || number > config.MAX_UNITS_PER_OP) throw new RangeError(`a whole number from 1 to ${config.MAX_UNITS_PER_OP} is needed`);
          const added = turn.then(async () => {
            if (stored !== null && stored !== number) throw new Error('this form was already sent with another number');
            const view = await step((items, now) => { if (stored === null) items.push(newItem('waiting', 'MANUAL', number, now)); });
            stored = number;
            return view;
          });
          turn = added.catch(() => {});
          return added;
        },
      };
    },
    /** Puts an expired count into today, as a new entry in place of the old one, so that both can never be sent. */
    addAgain: (opId) => step((items, now) => {
      const at = find(items, opId, 'canAddAgain');
      if (at >= 0) items[at] = newItem('waiting', 'MANUAL', items[at].units, now);
    }),
    remove: (opId) => step((items) => {
      const at = find(items, opId, 'canRemove');
      if (at >= 0) items.splice(at, 1);
    }),
    /** Removes everything this account holds on the device. Only for a person who chose that when signing out. */
    clear: () => step((items) => { items.length = 0; }),
  };
}
