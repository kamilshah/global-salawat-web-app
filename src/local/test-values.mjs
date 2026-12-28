// Test values only, for the app on one computer. No value is approved: each one is [TBD] in the specification.
// The app must never import this file.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const MAX_OP_AGE = 24 * HOUR;
const MAX_UNITS_PER_OP = 1000;
export const COUNT_SETTINGS = { MAX_OP_AGE, CLOCK_SKEW: 2 * MINUTE, KEY_SLACK: HOUR, KEY_RETENTION: 26 * HOUR, MAX_UNITS_PER_OP, MAX_BODY_BYTES: 1000 };
export const SIGN_IN_SETTINGS = { SIGN_IN_LASTS: 10 * MINUTE, SIGN_UP_LASTS: 15 * MINUTE, TERMS_VERSION: 'made-up-1', MAX_BODY_BYTES: 1000 };
export const DELETE_CHUNK_ROWS = 100;
/** What the app is told next to the account and its zone. */
export const ABOUT = { test: true, settings: { MAX_OP_AGE, MAX_UNITS_PER_OP, REMIND_AFTER: 12 * HOUR, FIRST_WAIT: 2000, LONGEST_WAIT: MINUTE } };
