// What the app asks its own server. An answer is used only if it has the right shape: a page of a public Wi-Fi or a proxy can
// answer too.
const PATIENCE = 10_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;

const get = (path) => fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(PATIENCE) });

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
