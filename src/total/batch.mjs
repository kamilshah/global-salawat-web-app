// The public total: one batch, that somebody runs, may change it (#121 scope 2 and 3; #57 §9). There is no scheduler. The
// database works out and stores everything in one transaction, so that no number ever leaves it on the way.
const SETTINGS = ['PUB_INTERVAL', 'PUB_STEP', 'PUB_MIN_DELTA', 'PUB_MIN_CONTRIBUTORS', 'PUB_MIN_TOTAL_CONTRIBUTORS'];

// The checks come first, and each "IS NOT 1" also takes something missing for a fault. I3, then I5, I8a and I8b with the step
// stored with the value, from which I8c and I8d follow, then I9. Then whether enough people took part, and whether the value differs enough. A first value is
// compared with 0. A number from JavaScript arrives as a REAL, with which a division would not round down. Nobody can tell how many people count without an account,
// so there enough separate additions are needed, and enough people too if anybody with an account has counted since (#202, ADR-003). Later periods than the present one can't be, so an account noted for one means that the number is wrong too.
const EVALUATE = `WITH s (slot, run, step, min_delta, min_n, min_ever, min_added) AS (SELECT CAST(? AS INTEGER), ?, CAST(? AS INTEGER), CAST(? AS INTEGER), CAST(? AS INTEGER), CAST(? AS INTEGER), CAST(? AS INTEGER))
  UPDATE publication_run SET last_slot = (SELECT slot FROM s), run = (SELECT run FROM s), outcome = (
    SELECT CASE
      WHEN b.id IS NULL OR p.id IS NULL OR t.id IS NULL OR g.id IS NULL OR a.id IS NULL THEN 'COUNTER_MISSING'
      WHEN (m.kept = g.i AND m.accepted = g.i AND m.gross = g.g AND m.corrected = g.c) IS NOT 1 THEN 'MONTHS_DISAGREE'
      WHEN coalesce(b.slot, b.gross_added_units, b.corrected_units, b.exact_units, b.published_units, b.step, b.ended_period) IS NOT NULL AND (
        b.exact_units = b.gross_added_units - b.corrected_units
        AND b.ended_period >= 1 AND b.corrected_units >= 0 AND b.published_units >= 0 AND b.published_units = b.exact_units / b.step * b.step
        AND g.g >= b.gross_added_units AND g.c >= b.corrected_units) IS NOT 1 THEN 'VALUE_DISAGREES'
      WHEN p.period_id <= b.ended_period OR p.n < (SELECT count(*) FROM account_counters WHERE last_period_id >= p.period_id) THEN 'PERIOD_TOO_LOW'
      WHEN (p.n >= s.min_n AND t.n >= s.min_ever OR p.n = 0 AND s.min_added > 0) AND a.n >= s.min_added AND abs(g.i / s.step * s.step - coalesce(b.published_units, 0)) >= s.min_delta THEN 'PUBLISHED'
      ELSE 'NOT_YET' END
    FROM s
      LEFT JOIN publication_basis b ON true LEFT JOIN period_cohort p ON true LEFT JOIN total_cohort t ON true LEFT JOIN addition_cohort a ON true
      LEFT JOIN (SELECT id, gross_added_units AS g, corrected_units AS c, gross_added_units - corrected_units AS i FROM global_counter) g ON true
      LEFT JOIN (SELECT coalesce(sum(live_units + pool_units), 0) AS kept, coalesce(sum(accepted_units), 0) AS accepted,
        coalesce(sum(gross_units), 0) AS gross, coalesce(sum(corrected_units), 0) AS corrected FROM month_totals) m ON true)
  WHERE last_slot < (SELECT slot FROM s)`;
const OWN = "EXISTS (SELECT 1 FROM publication_run WHERE run = ? AND outcome = 'PUBLISHED')";
const PUBLISH = `WITH s (slot, step) AS (SELECT CAST(? AS INTEGER), CAST(? AS INTEGER))
  UPDATE publication_basis SET (slot, gross_added_units, corrected_units, exact_units, published_units, step, ended_period) = (
    SELECT slot, gross_added_units, corrected_units, gross_added_units - corrected_units, (gross_added_units - corrected_units) / step * step, step, period_id
    FROM s, global_counter, period_cohort)
  WHERE ${OWN}`;
const NEXT_PERIOD = `UPDATE period_cohort SET period_id = period_id + 1, n = 0 WHERE ${OWN}`;
const COUNT_AGAIN = `UPDATE addition_cohort SET n = 0 WHERE ${OWN}`;

const REPAIR = `INSERT INTO period_cohort (id, period_id, n)
  SELECT 1, now.period_id, (SELECT count(*) FROM account_counters WHERE last_period_id = now.period_id)
  FROM (SELECT max(coalesce((SELECT max(last_period_id) FROM account_counters), 1), coalesce((SELECT period_id FROM period_cohort), 1), coalesce(ended_period, 0) + 1) AS period_id
    FROM publication_basis) AS now
  WHERE true ON CONFLICT (id) DO UPDATE SET period_id = excluded.period_id, n = excluded.n`;

/** Every value is [TBD], so each one must be given: the interval in milliseconds, the others whole numbers. PUB_MIN_ADDITIONS is given only where people count without an account. */
function check(settings = {}) {
  const names = [...SETTINGS, ...(Object.hasOwn(settings, 'PUB_MIN_ADDITIONS') ? ['PUB_MIN_ADDITIONS'] : [])];
  for (const name of Object.keys(settings)) if (!names.includes(name)) throw new Error(`unknown setting: ${name}`);
  for (const name of names) if (!Number.isSafeInteger(settings[name]) || settings[name] < 1) throw new Error(`${name} is [TBD]`);
  return { PUB_MIN_ADDITIONS: 0, ...settings };
}

/**
 * db, clock, log: as for createSubmissionHandler. run(): one batch for the present time slot. It gives and logs what came of it, by a
 * fixed name and never with a number: PUBLISHED; NOT_YET; SLOT_USED; SLOT_AHEAD, if the last used slot is later than now; or
 * FAULT with the reason, after which nothing is published until it is repaired. repairPeriod(): works the number of people of
 * the period out again from the accounts, and never goes back to a period that the published value ended. Whoever took part and was deleted since is then not in it, so it is never too high.
 */
export function createPublicTotal({ db, clock, log, settings, newId = () => crypto.randomUUID() }) {
  const { PUB_INTERVAL, PUB_STEP, PUB_MIN_DELTA, PUB_MIN_CONTRIBUTORS, PUB_MIN_TOTAL_CONTRIBUTORS, PUB_MIN_ADDITIONS } = check(settings);
  const tell = (outcome, reason) => { log({ event: 'public-total', outcome, ...(reason && { reason }) }); return outcome; };
  return {
    async run() {
      const slot = Math.floor(clock() / PUB_INTERVAL) * PUB_INTERVAL;
      const run = newId();
      await db.batch([
        [EVALUATE, slot, run, PUB_STEP, PUB_MIN_DELTA, PUB_MIN_CONTRIBUTORS, PUB_MIN_TOTAL_CONTRIBUTORS, PUB_MIN_ADDITIONS],
        [PUBLISH, slot, PUB_STEP, run],
        [COUNT_AGAIN, run],
        [NEXT_PERIOD, run],
      ]);
      const [last] = await db.all('SELECT last_slot, run, outcome FROM publication_run');
      if (!last) return tell('FAULT', 'COUNTER_MISSING');
      if (last.run !== run) return tell(last.last_slot > slot ? 'SLOT_AHEAD' : 'SLOT_USED');
      return ['PUBLISHED', 'NOT_YET'].includes(last.outcome) ? tell(last.outcome) : tell('FAULT', last.outcome);
    },
    async repairPeriod() {
      await db.batch([[REPAIR]]);
      if (!(await db.all('SELECT 1 FROM publication_basis')).length) return tell('FAULT', 'COUNTER_MISSING');
      return tell('PERIOD_REPAIRED');
    },
  };
}
