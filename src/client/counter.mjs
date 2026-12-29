// What a person counts, kept on the device until the server has saved it (ADR-002 TD-02, TD-15; #101). No screen here.
import { readAnswer } from './answer.mjs';
import { loadSettings } from './settings.mjs';

/**
 * An item: { opId, units, source, claimedAt, localDate, state, reason, groupId }. groupId: null for the person alone. States:
 *   open      tapped, not submitted
 *   waiting   submitted, no attempt to send it has started. From here on opId, units, source, claimedAt and groupId never change
 *   sent      one attempt has started; resent: more than one. It may already be counted, so it never becomes expired by age
 *   refused   the server refused it, for the reason given
 *   expired   too old to send, and surely never counted
 *   unknown   refused after an earlier attempt that may have been counted
 * The last three are final: they are never sent, whatever the clock says later. Only the person removes them.
 */
const TO_SEND = ['waiting', 'sent', 'resent'];
const NEEDS_ATTENTION = ['refused', 'expired', 'unknown'];
const canRemove = (item) => NEEDS_ATTENTION.includes(item.state);
/** Refused for the group only, so the count can go to the person alone, with its own time. */
const FOR_THE_GROUP = ['GROUP_MEMBERSHIP_INVALID', 'GROUP_DAILY_LIMIT'];
const NOT_COUNTED = ['OP_INVALID_TIME', ...FOR_THE_GROUP];
/** Only what was surely not counted. */
const canAddAgain = (item) => item.state === 'expired' || (item.state === 'refused' && NOT_COUNTED.includes(item.reason));

/**
 * store.update(account, change): reads the items of one account, lets change(items) alter them, stores them and gives back
 * what change returned, all in one transaction. It rejects with NotSavedError if that fails.
 * account: an opaque reference to the signed-in account. dateOf(ms): the local date in the zone of the account.
 * send(body): one POST /v1/submissions; gives the Response, or throws. It should give up after a while. online(): false if the
 * device knows it is offline, so that no attempt starts.
 */
export function createCounter({ store, account, clock, dateOf, settings, send, online = () => true, newId = () => crypto.randomUUID() }) {
  const config = loadSettings(settings);
  if (typeof account !== 'string' || !account) throw new Error('an account is needed');

  const newItem = (state, source, units, at, groupId = null) => ({ opId: newId(), units, source, claimedAt: at, localDate: dateOf(at), state, reason: null, groupId });
  const tooOld = (item, now) => now - item.claimedAt > config.MAX_OP_AGE;

  function describe(stored, now) {
    // An attempted item past the age is shown as checking: a last retry will tell whether it was counted.
    const items = stored.map((i) => ({ ...i, canRemove: canRemove(i), canAddAgain: canAddAgain(i), state: ['sent', 'resent'].includes(i.state) ? (tooOld(i, now) ? 'checking' : 'waiting') : i.state }));
    const units = (...states) => items.filter((i) => states.includes(i.state)).reduce((sum, i) => sum + i.units, 0);
    const open = items.filter((i) => i.state === 'open');
    const oldest = open.length ? Math.max(...open.map((i) => now - i.claimedAt)) : null;
    return {
      notSubmitted: units('open'),
      waiting: units('waiting'),
      checking: units('checking'),
      needsAttention: units(...NEEDS_ATTENTION),
      oldest,
      remind: oldest !== null && oldest >= config.REMIND_AFTER,
      items,
    };
  }

  /** Every step first marks what has become too old, then does its work, in one transaction. */
  const transact = (work) => store.update(account, (items) => {
    const now = clock();
    for (const item of items) if (['open', 'waiting'].includes(item.state) && tooOld(item, now)) item.state = 'expired';
    return work(items, now);
  });
  /** A step that gives the new view. */
  const step = (work = () => {}) => transact((items, now) => { work(items, now); return describe(items, now); });

  /** Stores that an attempt starts, before it does. Gives the item to send, or null. */
  const start = (tried) => transact((items) => {
    const item = items.find((i) => TO_SEND.includes(i.state) && !tried.has(i.opId));
    if (!item) return null;
    item.state = item.state === 'waiting' ? 'sent' : 'resent';
    return item;
  });

  /** Stores what an answer means. Another tab may have changed the item since the attempt started. */
  const settle = (opId, { kind, code }) => transact((items) => {
    const at = items.findIndex((i) => i.opId === opId);
    if (at < 0) return;
    const item = items[at];
    if (kind === 'saved') items.splice(at, 1);
    else if (['sent', 'resent'].includes(item.state)) {
      const maybeCounted = item.state === 'resent' && ['OP_TOO_OLD', ...NOT_COUNTED].includes(code);
      item.state = maybeCounted ? 'unknown' : kind === 'tooOld' ? 'expired' : 'refused';
      item.reason = code;
    }
  });

  let failures = 0;
  let running = null;
  let askedAgain = false;

  /** At most one attempt for each item that can be sent, until none is left or something says stop. */
  async function sendAll(tried, saved) {
    while (online()) {
      const item = await start(tried);
      if (!item) return { stopped: null, after: 0 };
      tried.add(item.opId);
      const body = { op_id: item.opId, units: item.units, source: item.source, group_id: item.groupId ?? null, claimed_occurred_at: new Date(item.claimedAt).toISOString(), sent_at: new Date(clock()).toISOString() };
      const answer = await Promise.resolve(body).then(send).then(readAnswer).catch(() => ({ kind: 'later', after: 0 }));
      if (['later', 'signIn', 'locked'].includes(answer.kind)) return { stopped: answer.kind, after: answer.after };
      if (answer.kind !== 'skip') await settle(item.opId, answer);
      if (answer.kind === 'saved') { saved.push(answer.body); failures = 0; }
    }
    return { stopped: 'offline' };
  }

  async function run() {
    const tried = new Set();
    const saved = [];
    try {
      for (;;) {
        askedAgain = false;
        let { stopped, after } = await sendAll(tried, saved);
        const view = await step();
        if (askedAgain && !stopped) continue; // something may have been added since the last look
        if (!stopped && view.waiting + view.checking > 0) stopped = 'later'; // the server had a fault with some
        const wait = stopped === 'later' ? Math.max(after, Math.min(config.FIRST_WAIT * 2 ** failures, config.LONGEST_WAIT)) : null;
        if (stopped === 'later') failures += 1;
        return { saved, stopped, wait, view };
      }
    } finally {
      running = null;
    }
  }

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
    /** groupId: the group that all of it is also for, or null. */
    submit: (groupId = null) => step((items) => {
      for (const item of items) if (item.state === 'open') Object.assign(item, { state: 'waiting', groupId });
    }),
    /**
     * One form for one typed number. Until something is stored, the number can be changed. After that the form is used up:
     * the same number for the same group adds nothing, even if its entry has gone, and another number or group is an error.
     */
    form() {
      let stored = null;
      let turn = Promise.resolve();
      return {
        async add(value, groupId = null) {
          const text = String(value).trim();
          const number = /^\d+$/.test(text) ? Number(text) : 0;
          if (number < 1 || number > config.MAX_UNITS_PER_OP) throw new RangeError(`a whole number from 1 to ${config.MAX_UNITS_PER_OP} is needed`);
          const added = turn.then(async () => {
            if (stored && (stored.number !== number || stored.groupId !== groupId)) throw new Error('this form was already sent with another number or group');
            const view = await step((items, now) => { if (!stored) items.push(newItem('waiting', 'MANUAL', number, now, groupId)); });
            stored = { number, groupId };
            return view;
          });
          turn = added.catch(() => {});
          return added;
        },
      };
    },
    /**
     * Puts a count that was surely not counted into today, as a new entry in place of the old one, so that both can never be sent. It is for
     * the person alone. One that was only refused for its group keeps its own time.
     */
    addAgain: (opId) => step((items, now) => {
      const at = items.findIndex((i) => i.opId === opId && canAddAgain(i));
      if (at < 0) return;
      const { units, source, claimedAt, reason } = items[at];
      items[at] = FOR_THE_GROUP.includes(reason) && !tooOld(items[at], now) ? newItem('waiting', source, units, claimedAt) : newItem('waiting', 'MANUAL', units, now);
    }),
    remove: (opId) => step((items) => {
      const at = items.findIndex((i) => i.opId === opId && canRemove(i));
      if (at >= 0) items.splice(at, 1);
    }),
    /**
     * Sends everything waiting, oldest first, one at a time. saved: the server's answers. stopped: null when nothing is left to
     * try, 'offline', 'signIn', 'locked', or 'later' with wait: milliseconds until the next try is worthwhile.
     */
    sync() {
      askedAgain = true;
      running ??= run();
      return running;
    },
    /** Removes everything this account holds on the device. Only for a person who chose that when signing out. */
    clear: () => step((items) => { items.length = 0; }),
  };
}
