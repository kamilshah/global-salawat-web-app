// Settings for accepting submissions. Times are milliseconds. No value is approved, so every default is [TBD] and the
// service refuses to start until each one is given. MAX_BODY_BYTES is a proposed name, not on the interface sheet.
const TBD = '[TBD]';
const LEAST = { MAX_OP_AGE: 1, CLOCK_SKEW: 0, KEY_SLACK: 1, KEY_RETENTION: 1, MAX_UNITS_PER_OP: 1, MAX_BODY_BYTES: 1 };

export function loadConfig(values = {}) {
  for (const name of Object.keys(values)) if (!Object.hasOwn(LEAST, name)) throw new Error(`unknown setting: ${name}`);
  const config = {};
  for (const [name, least] of Object.entries(LEAST)) {
    const value = values[name] === undefined ? TBD : values[name];
    if (value === TBD) throw new Error(`${name} is ${TBD}`);
    if (!Number.isSafeInteger(value) || value < least) throw new Error(`${name} must be a whole number of at least ${least}`);
    config[name] = value;
  }
  // A key must outlive every retry that could still be accepted as new (ADR-002 TD-03 item 3).
  if (config.KEY_RETENTION < config.MAX_OP_AGE + config.CLOCK_SKEW + config.KEY_SLACK) {
    throw new Error('KEY_RETENTION must be at least MAX_OP_AGE + CLOCK_SKEW + KEY_SLACK');
  }
  return Object.freeze(config);
}
