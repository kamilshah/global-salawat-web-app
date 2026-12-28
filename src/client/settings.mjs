// Settings for counting on the device. Times are milliseconds. No value is approved, so every default is [TBD] and
// nothing starts until each one is given. MAX_OP_AGE and MAX_UNITS_PER_OP must equal the server's.
const TBD = '[TBD]';
const NAMES = ['MAX_OP_AGE', 'MAX_UNITS_PER_OP', 'REMIND_AFTER', 'FIRST_WAIT', 'LONGEST_WAIT'];

export function loadSettings(values = {}) {
  for (const name of Object.keys(values)) if (!NAMES.includes(name)) throw new Error(`unknown setting: ${name}`);
  for (const name of NAMES) {
    const value = values[name] ?? TBD;
    if (value === TBD) throw new Error(`${name} is ${TBD}`);
    if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a whole number of at least 1`);
  }
  if (values.REMIND_AFTER >= values.MAX_OP_AGE) throw new Error('REMIND_AFTER must be less than MAX_OP_AGE');
  return Object.freeze({ ...values });
}
