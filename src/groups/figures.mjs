// The published totals of public groups (#151 scope 6). The same timer as the shared total runs it, and one statement works them all
// out, so that no number leaves the database on the way. A first value needs MIN_PEOPLE in the group and at least one STEP; after
// that it moves only once MIN_PEOPLE different people have counted since it last did, down as well as up, and once in an interval.
const SETTINGS = ['PUB_INTERVAL', 'STEP', 'MIN_PEOPLE'];

// A number from JavaScript arrives as a REAL, with which a division would not round down.
const PUBLISH = `WITH s (slot, step, min_n) AS (SELECT CAST(? AS INTEGER), CAST(? AS INTEGER), CAST(? AS INTEGER)),
    now AS (SELECT c.group_id, c.total_units / s.step * s.step AS units FROM group_counters c, s)
  UPDATE group_figures SET published_units = now.units, slot = s.slot, period = period + 1, fresh = 0
  FROM s, now
  WHERE now.group_id = group_figures.group_id AND (group_figures.slot IS NULL OR group_figures.slot < s.slot) AND CASE
    WHEN published_units IS NULL THEN now.units >= s.step AND (SELECT count(*) FROM group_members m WHERE m.group_id = group_figures.group_id) >= s.min_n
    ELSE fresh >= s.min_n AND now.units <> published_units END`;

function check(settings = {}) {
  for (const name of Object.keys(settings)) if (!SETTINGS.includes(name)) throw new Error(`unknown setting: ${name}`);
  for (const name of SETTINGS) if (!Number.isSafeInteger(settings[name]) || settings[name] < 1) throw new Error(`${name} is [TBD]`);
  return settings;
}

/**
 * db, clock, log: as for createSubmissionHandler. run(): for the present time slot. clear(): after a restore, so that no old value is
 * shown. A cleared total is 0, not missing: it comes back only once MIN_PEOPLE different people have counted again.
 */
export function createGroupFigures({ db, clock, log, settings }) {
  const { PUB_INTERVAL, STEP, MIN_PEOPLE } = check(settings);
  const tell = (outcome) => { log({ event: 'group-totals', outcome }); return outcome; };
  return {
    async run() {
      await db.batch([[PUBLISH, Math.floor(clock() / PUB_INTERVAL) * PUB_INTERVAL, STEP, MIN_PEOPLE]]);
      return tell('DONE');
    },
    async clear() {
      await db.batch([['UPDATE group_figures SET published_units = 0, slot = NULL, period = period + 1, fresh = 0 WHERE published_units IS NOT NULL']]);
    },
  };
}
