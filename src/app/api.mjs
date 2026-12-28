// What the app asks its own server. An answer is used only if it has the right shape: a page of a public Wi-Fi or a proxy can
// answer too.
const PATIENCE = 10_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SENDING = 15_000;
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;

const get = (path) => fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(PATIENCE) });

/** For the counter and the corrections: one attempt to send a body to a path. */
export const sendTo = (path) => (body) => fetch(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(SENDING) });

/** Who is signed in: { account, zone, settings, test }, or null for nobody. Throws if it can't be known. */
export async function readSession() {
  const response = await get('/v1/session');
  if (response.status === 401 || response.status === 404) return null;
  const session = await response.json();
  if (!response.ok || typeof session.account !== 'string' || typeof session.zone !== 'string') throw new Error('not a session');
  return session;
}

/** { today, now, lifetime, days: [{ date, units }] }. Which day is today comes from the server, never from the device. */
export async function readTotals() {
  const response = await get('/v1/me/totals');
  const { today, now, lifetime_units: lifetime, days } = await response.json();
  const right = response.ok && DATE.test(today) && !Number.isNaN(Date.parse(now)) && isCount(lifetime) && days.every((d) => DATE.test(d.local_date) && isCount(d.units));
  if (!right) throw new Error('not totals');
  return { today, now: Date.parse(now), lifetime, days: days.map((d) => ({ date: d.local_date, units: d.units })) };
}

/** The entries of one day of this month, newest first: [{ id, units, acceptedAt, late }]. units: what is left of it. */
export async function readEntries(date) {
  const response = await get(`/v1/me/entries?date=${date}`);
  const { entries } = await response.json();
  const right = response.ok && entries.every((e) => typeof e.submission_id === 'string' && isCount(e.units) && !Number.isNaN(Date.parse(e.accepted_at)));
  if (!right) throw new Error('not entries');
  return entries.map((e) => ({ id: e.submission_id, units: e.units, acceptedAt: Date.parse(e.accepted_at), late: e.late_attribution === true }));
}
