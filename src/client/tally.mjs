// What somebody counts without an account, kept on their phone only (#202, ADR-003). No screen here.
// The server hears of a number, a new random code for it, and for how long this phone has tried. It never hears the totals.

const MINUTE = 60_000;
const NAMES = ['MAX_UNITS', 'RETRY_FOR', 'FIRST_WAIT', 'LONGEST_WAIT'];
const MOST = 999_999_999_999; // of a total that somebody types in
const DEVICE = 'device'; // the one record of this phone

/**
 * One record: { adult, agreed, total, day: { date, units }, queue, saved }.
 * agreed: the version of the words that the person agreed to, or null. Nothing is sent without it and the 18+ confirmation.
 * queue: { code, units, date, state, triedAt, tries }, date: the phone's when it was entered. States: open, tapped and not submitted; waiting;
 *   refused, surely not counted; unknown, perhaps counted. The last two are never sent again. triedAt: the first try that may have
 *   arrived, or null if there was surely none. tries: how many got no clear answer, or are still under way.
 *   Another tab can be trying too, so a clear refusal only takes its own try away.
 * saved: what can still be undone: { code, units, date, at, undos }, undos: how many undo requests got no clear answer, or are under way.
 */
const EMPTY = { adult: false, agreed: null, total: 0, day: { date: '', units: 0 }, queue: [], saved: [] };
const ENDED = ['refused', 'unknown'];

// The server's own words that it did nothing with this request, and could later. Anything else that isn't clear may have been stored.
const NOT_NOW = { 401: ['LOCKED'], 404: ['NOT_FOUND'], 429: ['DAY_FULL', 'TOO_MANY'], 503: ['CLOSED'] };

/**
 * What an answer to a number or an undo means, as { kind }: 'done' with undone; 'notNow', surely nothing was done; 'tooOld'; 'undoEnded'; 'refused'; 'conflict';
 * or 'unclear'. A status alone is never trusted, as public Wi-Fi pages answer too. after: the milliseconds the server asked to wait.
 */
async function read(response, units) {
  const body = await response.json().catch(() => null);
  const { status } = response;
  const code = body?.code;
  const seconds = response.headers.get('retry-after') ?? '';
  const after = /^\d{1,6}$/.test(seconds) ? Number(seconds) * 1000 : 0;
  if ([200, 201].includes(status) && body?.units === units && typeof body.undone === 'boolean') return { kind: 'done', undone: body.undone };
  if (NOT_NOW[status]?.includes(code)) return { kind: 'notNow', code, after };
  if (status === 422 && code === 'OP_TOO_OLD') return { kind: 'tooOld' };
  if (status === 410 && code === 'UNDO_ENDED') return { kind: 'undoEnded' };
  if (status === 400 && code === 'VALIDATION_FAILED') return { kind: 'refused' };
  if (status === 409 && code === 'OP_CONFLICT') return { kind: 'conflict' };
  return { kind: 'unclear', fault: status === 500, after };
}
const attempt = (send, body, units) => Promise.resolve(body).then(send).then((r) => read(r, units)).catch(() => ({ kind: 'unclear', after: 0 }));

function check(settings = {}) {
  for (const name of Object.keys(settings)) if (!NAMES.includes(name)) throw new Error(`unknown setting: ${name}`);
  for (const name of NAMES) if (!Number.isSafeInteger(settings[name]) || settings[name] < 1) throw new Error(`${name} is [TBD]`);
  return settings;
}

/** A whole number as typed, or an error. */
function whole(value, least, most) {
  const text = String(value).trim();
  const number = /^\d{1,15}$/.test(text) ? Number(text) : -1;
  if (number < least || number > most) throw new RangeError(`a whole number from ${least} to ${most} is needed`);
  return number;
}

/**
 * store: as for createCounter, a store of its own. dateOf(ms): the date on the phone. words: the version of the words to agree to. add(body), undo(body): one request each, which give the Response or
 * throw, and give up after a while. Every function gives the view, and rejects with a NotSavedError if the phone can't store.
 */
export function createTally({ store, clock, dateOf, settings, words, add, undo, online = () => true, newId = () => crypto.randomUUID() }) {
  const { MAX_UNITS, RETRY_FOR, FIRST_WAIT, LONGEST_WAIT } = check(settings);
  if (typeof words !== 'string' || !words) throw new Error('the version of the words is needed');
  const isReady = (phone) => phone.adult && phone.agreed === words;

  /** Every step in one transaction: first the day and what can't be undone any more, then its work. */
  const transact = (work) => store.update(DEVICE, (items) => {
    const now = clock();
    const phone = items[0] ?? structuredClone(EMPTY);
    const date = dateOf(now);
    if (phone.day.date !== date) phone.day = { date, units: 0 };
    phone.saved = phone.saved.filter((s) => s.undos > 0 || now - s.at <= RETRY_FOR);
    const result = work(phone, now);
    items[0] = phone;
    return result;
  });

  function describe(phone, now) {
    const { total, day, queue, saved } = phone;
    // Past the time for retries, one last try tells whether it was counted.
    const items = queue.map(({ triedAt, tries, ...i }) => ({ ...i, state: i.state === 'waiting' && triedAt !== null && now - triedAt > RETRY_FOR ? 'checking' : i.state }));
    const units = (...states) => items.filter((i) => states.includes(i.state)).reduce((sum, i) => sum + i.units, 0);
    return { ready: isReady(phone), total, today: day.units, date: day.date, notSubmitted: units('open'), waiting: units('waiting'), checking: units('checking'), needsAttention: units(...ENDED), items, saved: saved.map(({ undos, ...s }) => ({ ...s, unheard: undos > 0 })).toReversed() };
  }
  const step = (work = () => {}) => transact((phone, now) => { work(phone, now); return describe(phone, now); });

  const newItem = (state, units, now) => ({ code: newId(), units, date: dateOf(now), state, triedAt: null, tries: 0 });
  const count = (phone, { units, date }) => {
    phone.total += units;
    if (date === phone.day.date) phone.day.units += units;
  };
  const end = (code, work) => step((phone) => {
    const at = phone.queue.findIndex((i) => i.code === code && ENDED.includes(i.state));
    if (at >= 0) work(phone, phone.queue.splice(at, 1)[0]);
  });

  /** Notes the first try before it is made. */
  const start = (tried) => transact((phone, now) => {
    if (!isReady(phone)) return { stop: 'agree' };
    const item = phone.queue.find((i) => i.state === 'waiting' && !tried.has(i.code));
    if (!item) return null;
    item.triedAt ??= now;
    item.tries += 1;
    // A phone whose clock went back says 0, which ADR-003 accepts.
    return { code: item.code, units: item.units, triedFor: Math.max(0, Math.floor((now - item.triedAt) / MINUTE)) };
  });

  /** Stores what an answer means. Another tab may have done so already, or the person may have cleared the phone. */
  const settle = ({ code }, { kind, undone }) => transact((phone, now) => {
    const at = phone.queue.findIndex((i) => i.code === code && i.state === 'waiting');
    if (at < 0) return;
    const item = phone.queue[at];
    if (kind === 'done') {
      phone.queue.splice(at, 1);
      if (undone) return;
      count(phone, item);
      phone.saved.push({ code, units: item.units, date: item.date, at: now, undos: 0 });
    } else if (kind !== 'unclear') {
      if (kind !== 'conflict') item.tries -= 1;
      const surely = item.tries === 0 && ['notNow', 'refused'].includes(kind);
      if (surely) item.triedAt = null;
      if (kind !== 'notNow') item.state = surely ? 'refused' : 'unknown';
    }
  });

  let failures = 0;
  let running = null;
  let askedAgain = false;

  async function sendAll(tried) {
    while (online()) {
      const item = await start(tried);
      if (!item) return { stopped: null, after: 0 };
      if (item.stop) return { stopped: item.stop, after: 0 };
      tried.add(item.code);
      const answer = await attempt(add, { code: item.code, units: item.units, tried_for: item.triedFor }, item.units);
      await settle(item, answer);
      if (answer.kind === 'done') failures = 0;
      if (answer.kind === 'notNow') return { stopped: { LOCKED: 'locked', DAY_FULL: 'full' }[answer.code] ?? 'later', after: answer.after };
      if (answer.kind === 'unclear' && !answer.fault) return { stopped: 'later', after: answer.after };
    }
    return { stopped: 'offline', after: 0 };
  }

  async function run() {
    const tried = new Set();
    try {
      for (;;) {
        askedAgain = false;
        let { stopped, after } = await sendAll(tried);
        const view = await step();
        if (askedAgain && !stopped) continue; // something may have been added since the last look
        if (!stopped && view.waiting + view.checking > 0) stopped = 'later'; // the server had a fault with some
        const again = ['later', 'full'].includes(stopped);
        const wait = again ? Math.max(after, stopped === 'full' ? LONGEST_WAIT : Math.min(FIRST_WAIT * 2 ** failures, LONGEST_WAIT)) : null;
        if (again) failures += 1;
        return { stopped, wait, view };
      }
    } finally {
      running = null;
    }
  }

  return {
    view: () => step(),
    agree: () => step((phone) => { phone.adult = true; phone.agreed = words; }),
    tap: () => step((phone, now) => {
      const current = phone.queue.findLast((i) => i.state === 'open' && i.date === dateOf(now) && i.units < MAX_UNITS);
      if (current) current.units += 1;
      else phone.queue.push(newItem('open', 1, now));
    }),
    takeOff: () => step(({ queue }) => {
      const at = queue.findLastIndex((i) => i.state === 'open');
      if (at < 0) return;
      queue[at].units -= 1;
      if (queue[at].units === 0) queue.splice(at, 1);
    }),
    submit: () => step(({ queue }) => { for (const item of queue) if (item.state === 'open') item.state = 'waiting'; }),
    /** One form for one typed number: once it is stored, sending the same form again adds nothing. */
    form() {
      let stored = null;
      let turn = Promise.resolve();
      return {
        async add(value) {
          const units = whole(value, 1, MAX_UNITS);
          const added = turn.then(async () => {
            if (stored !== null && stored !== units) throw new Error('this form was already sent with another number');
            const view = await step((phone, now) => { if (stored === null) phone.queue.push(newItem('waiting', units, now)); });
            stored = units;
            return view;
          });
          turn = added.catch(() => {});
          return added;
        },
      };
    },
    /** For what needs attention: takes it off the phone. */
    remove: (code) => end(code, () => {}),
    /** For what may have been counted: adds it to the numbers of this phone. Nothing is sent, so the shared total can't get it twice. */
    keep: (code) => end(code, (phone, item) => { if (item.state === 'unknown') count(phone, item); }),
    /** The running total, as the person types it. */
    async setTotal(value) {
      const total = whole(value, 0, MOST);
      return step((phone) => { phone.total = total; });
    },
    /**
     * Takes one saved number back. Gives { outcome, view }: 'undone'; 'later', nothing was done; 'unheard', perhaps it was, so try again; 'ended', too late and
     * nothing was done; 'unsure', too late and nobody can tell; or 'gone', it isn't here any more.
     */
    async undo(code) {
      const mine = await transact((phone) => {
        const saved = phone.saved.find((s) => s.code === code);
        if (!saved) return null;
        saved.undos += 1; // noted before it is sent
        return { units: saved.units };
      });
      if (!mine) return { outcome: 'gone', view: await step() };
      const { kind, undone } = await attempt(undo, { code }, mine.units);
      let outcome = 'unheard';
      const view = await step((phone) => {
        const at = phone.saved.findIndex((s) => s.code === code);
        if (kind === 'done' && undone) outcome = 'undone';
        if (at < 0) { if (outcome !== 'undone') outcome = 'gone'; return; } // another tab has ended it meanwhile, or the phone was cleared
        if (['notNow', 'undoEnded'].includes(kind)) phone.saved[at].undos -= 1;
        const doubt = phone.saved[at].undos > 0;
        if (kind === 'notNow' && !doubt) outcome = 'later';
        if (kind === 'undoEnded') outcome = doubt ? 'unsure' : 'ended';
        if (['later', 'unheard'].includes(outcome)) return;
        const [{ units, date }] = phone.saved.splice(at, 1);
        if (outcome !== 'undone') return;
        phone.total = Math.max(0, phone.total - units);
        if (date === phone.day.date) phone.day.units = Math.max(0, phone.day.units - units);
      });
      return { outcome, view };
    },
    /** Sends everything that waits, oldest first. stopped: null, 'agree', 'offline', 'locked', 'full' (the ceiling of the day) or 'later', the last two with wait. */
    sync() {
      askedAgain = true;
      running ??= run();
      return running;
    },
    /** Takes everything off this phone. What the server has counted stays in the shared total. */
    clear: () => store.update(DEVICE, (items) => { items.length = 0; }).then(() => describe(structuredClone(EMPTY), clock())),
  };
}
