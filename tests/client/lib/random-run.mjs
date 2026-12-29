// One seeded run: a person counting in two tabs and in a second account, while things go wrong. Synthetic data only.
//
// The bookkeeping is separate from the client's: it counts what the person did, and compares that with what is stored on the
// device and what is in the ledger. A request reaches the server at once or within 30 minutes, which is less than the time
// that the server keeps its duplicate-check keys beyond the greatest age. An answer can come back at any time, or never.
import { NotSavedError } from '../../../src/client/errors.mjs';
import { dump, group } from '../../db/lib/database.mjs';
import { TEST_VALUES } from '../../submissions/lib/config.mjs';
import { drift } from '../../submissions/lib/oracle.mjs';
import { mulberry32 } from '../../synthetic/lib/harness.mjs';
import { MINUTE, SETTINGS, device } from './device.mjs';
import { server } from './server.mjs';

const TRAVEL = 30 * MINUTE;
const NEVER_COUNTED = ['open', 'waiting', 'expired', 'refused'];
const sum = (list) => list.reduce((total, n) => total + n, 0);

export async function randomRun(seed, steps) {
  const rnd = mulberry32(seed);
  const below = (n) => Math.floor(rnd() * n);
  const pick = (list) => list[below(list.length)];
  const events = {};
  const note = (name) => { events[name] = (events[name] ?? 0) + 1; };
  const must = (ok, message) => { if (!ok) throw new Error(message); };

  const s = server();
  s.sqlite.exec("INSERT INTO accounts (id, zone, created_at) VALUES ('acct-owner', 'UTC', 0)");
  group(s.sqlite, 'g-1'); // with everybody, until somebody leaves
  const d = device();
  const { update } = d.store;
  let failing = 0; // the chance that a storage step fails
  let calm = false; // true: every request arrives and is answered
  d.store.update = async (...args) => {
    if (rnd() < failing) { note('storage failed'); throw new NotSavedError(); }
    return update(...args);
  };

  const people = ['1', '2'].map((n) => ({
    ref: `ref-${n}`, account: `acct-${n}`, person: 0, // units the person counted, less those taken off
    removed: new Map(), // op -> units the person removed from the device
    twice: new Set(), // ops in the ledger more than once
    replaced: new Set(), // ops whose units went into a new one
  }));
  const attempts = []; // { opId, offset }: each request the server received, with how far the device clock was ahead
  const made = new Map(); // op -> how far the device clock was ahead when it was made
  const offset = () => d.clock - s.clock.now;

  // Tabs. A request can wait on its way (tab.travelling) while everything else goes on.
  const tab = (who) => {
    const t = { who, travelling: null, running: null, closed: false, arrived: null };
    t.app = d.open(who.ref, { send: (body) => travel(t, body) });
    return t;
  };
  async function travel(t, body) {
    const deliver = async () => { attempts.push({ opId: body.op_id, offset: Date.parse(body.sent_at) - s.clock.now + t.delay }); return s.sendAs(t.who.account)(body); };
    t.delay = 0;
    const fate = calm ? 'ok' : pick(['ok', 'ok', 'ok', 'request lost', 'answer lost', 'server fault', 'slow request', 'slow answer', 'slow answer']);
    if (fate === 'request lost') { note(fate); throw new TypeError('no connection'); }
    if (fate === 'server fault') { note(fate); return new Response('{"code":"INTERNAL"}', { status: 500 }); }
    if (fate === 'ok') return deliver();
    if (fate === 'answer lost') { await deliver(); note(fate); throw new TypeError('no connection'); }
    const sentAt = s.clock.now;
    const answer = fate === 'slow answer' ? await deliver() : null;
    return new Promise((resolve, reject) => {
      t.travelling = {
        // It goes on its way even if its tab was closed. Then nobody hears the answer.
        async arrive() {
          t.travelling = null;
          t.delay = s.clock.now - sentAt;
          if (!answer && t.delay > TRAVEL) return reject(new TypeError('timed out'));
          const response = answer ?? await deliver();
          if (t.closed) note('saved after closing');
          return resolve(response);
        },
      };
      t.arrived();
    });
  }
  /** Waits until the tab has finished sending, or its request is on its way. */
  const settle = (t) => (t.running && !t.travelling ? Promise.race([t.running, new Promise((resolve) => { t.arrived = resolve; })]) : null);
  function sync(t) {
    if (t.running) return settle(t);
    t.running = t.app.sync().catch((error) => { must(error instanceof NotSavedError, `sync: ${error.message}`); }).then((result) => {
      t.running = null;
      for (const _ of result?.saved ?? []) note('saved');
    });
    return settle(t);
  }
  const arrive = async (t) => { if (t.travelling) { await t.travelling.arrive(); await settle(t); } };

  const tabs = [tab(people[0]), tab(people[0]), tab(people[1])];
  const closed = [];

  /** An action of the person. If the device says "not saved", nothing may have changed. */
  async function act(t, run, then) {
    const before = JSON.stringify(d.held(t.who.ref));
    try {
      await run();
    } catch (error) {
      must(error instanceof NotSavedError, error.message);
      must(JSON.stringify(d.held(t.who.ref)) === before, 'not saved, but something changed');
      return;
    }
    then?.();
  }
  const attention = (t) => pick(d.held(t.who.ref).filter((i) => ['expired', 'refused', 'unknown'].includes(i.state)));

  const actions = {
    tap: (t) => act(t, () => t.app.tap(), () => { t.who.person += 1; }),
    async takeOff(t) {
      const open = d.held(t.who.ref).some((i) => i.state === 'open' && d.clock - i.claimedAt <= SETTINGS.MAX_OP_AGE);
      await act(t, () => t.app.takeOff(), () => { if (open) t.who.person -= 1; });
    },
    submit: (t) => act(t, () => t.app.submit(pick([null, 'g-1']))),
    /** The person leaves the group, or is in it again. */
    async membership({ who: { account } }) {
      if (s.sqlite.prepare("DELETE FROM group_members WHERE account_id = ?").run(account).changes) return note('left the group');
      return s.sqlite.prepare("INSERT INTO group_members (group_id, account_id, ref, role, may_invite, joined_day, words_version) VALUES ('g-1', ?, lower(hex(randomblob(16))), 'MEMBER', 0, '2027-01-01', 'v1')").run(account);
    },
    async type(t) {
      const number = 1 + below(9);
      const form = t.app.form();
      const chosen = pick([null, 'g-1']);
      let counted = false;
      for (let i = 0; i < 2; i += 1) await act(t, () => form.add(String(number), chosen), () => { counted = true; });
      if (counted) t.who.person += number;
    },
    async addAgain(t) {
      const item = attention(t);
      if (!item) return;
      const again = item.state === 'expired' || (item.state === 'refused' && ['OP_INVALID_TIME', 'GROUP_MEMBERSHIP_INVALID'].includes(item.reason));
      await act(t, () => t.app.addAgain(item.opId), () => { if (again) { t.who.replaced.add(item.opId); note('added again'); if (item.reason === 'GROUP_MEMBERSHIP_INVALID') note('added for the person alone'); } });
    },
    async remove(t) {
      const item = attention(t);
      if (item) await act(t, () => t.app.remove(item.opId), () => { t.who.removed.set(item.opId, item.units); note('removed'); });
    },
    async clear(t) {
      if (below(8)) return;
      const held = d.held(t.who.ref);
      await act(t, () => t.app.clear(), () => { for (const i of held) t.who.removed.set(i.opId, i.units); note('cleared'); });
    },
    sync,
    bothSync: () => Promise.all([sync(tabs[0]), sync(tabs[1])]),
    arrive,
    lateArrive: () => (closed.length ? arrive(pick(closed)) : null),
    /** Closes the tab, perhaps while it sends, and opens it again. */
    async reopen(t) {
      t.closed = true;
      if (t.travelling) { closed.push(t); note('closed while sending'); }
      tabs[tabs.indexOf(t)] = tab(t.who);
    },
    async wait() { const ms = pick([1, 10, 60, 200, 400, 800]) * MINUTE; d.clock += ms; s.clock.now += ms; },
    async deviceClock() { d.clock += pick([-1, 1]) * pick([1, 30, 400, 800, 365 * 24 * 60]) * MINUTE; },
    async clockRight() { d.clock = s.clock.now; },
    async storage() { failing = failing ? 0 : 0.3; },
  };
  const WEIGHTS = { tap: 6, takeOff: 2, submit: 4, type: 3, addAgain: 3, remove: 1, clear: 1, sync: 7, bothSync: 2, arrive: 5, lateArrive: 2, reopen: 2, wait: 3, deviceClock: 2, clockRight: 2, storage: 1, membership: 2 };
  const choices = Object.entries(WEIGHTS).flatMap(([name, n]) => Array(n).fill(name));

  function check() {
    const { ledger } = dump(s.sqlite);
    for (const who of people) {
      const held = d.held(who.ref);
      for (const i of held) if (!made.has(i.opId)) made.set(i.opId, offset());
      const rows = ledger.filter((r) => r.account_id === who.account);
      const counted = new Map(rows.map((r) => [r.op_id, r.units]));
      for (const i of held) {
        must(!NEVER_COUNTED.includes(i.state) || !counted.has(i.opId), `counted, but shown as ${i.state}`);
        must((counted.get(i.opId) ?? i.units) === i.units, 'counted with another number');
      }
      for (const opId of who.replaced) must(!counted.has(opId), 'counted, and added again as well');
      // Every op the person ever made is on the device, in the ledger or removed by the person. Each is taken once here.
      const all = new Map([...who.removed, ...held.map((i) => [i.opId, i.units]), ...counted]);
      must(sum([...all.values()]) === who.person, `the person counted ${who.person}, but ${sum([...all.values()])} is accounted for`);
      // In the ledger twice: only for the accepted cause (Scope 5): the device clock was moved back after the op was made,
      // so that it looked young again, and the key of the first time had expired.
      for (const opId of counted.keys()) {
        const times = rows.filter((r) => r.op_id === opId).map((r) => r.accepted_at);
        for (let i = 1; i < times.length; i += 1) {
          const back = attempts.some((a) => a.opId === opId && a.offset < made.get(opId));
          must(back && times[i] >= times[i - 1] + TEST_VALUES.KEY_RETENTION, 'counted twice without the accepted cause');
        }
        if (times.length > 1) who.twice.add(opId);
      }
    }
    const wrong = drift(s.sqlite, { now: s.clock.now, retention: TEST_VALUES.KEY_RETENTION });
    must(!wrong.length, `the ledger and its totals disagree: ${JSON.stringify(wrong[0])}`);
  }

  const done = [];
  try {
    for (let n = 0; n < steps; n += 1) {
      const name = pick(choices);
      done.push(name);
      await actions[name](pick(tabs));
      check();
    }
    // In the end everything works again. Then nothing may be left on its way.
    done.push('the end');
    failing = 0;
    calm = true;
    d.clock = s.clock.now;
    for (const t of [...closed, ...tabs]) await arrive(t);
    for (const t of tabs) { await t.running; await t.app.submit(); await sync(t); }
    check();
    for (const who of people) {
      for (const { state } of d.held(who.ref)) { must(['expired', 'refused', 'unknown'].includes(state), `left as ${state} at the end`); note(state); }
      for (const _ of who.twice) note('accepted second count');
    }
  } catch (error) {
    throw new Error(`step ${done.length} (${done.slice(-6).join(', ')}): ${error.message}`, { cause: error });
  }
  return events;
}
