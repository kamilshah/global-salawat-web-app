// Stands in for sign-in on one computer (#106 scope 8): everybody who reaches the local server is this one made-up person.
// The app must never import this file. The real app gets all of it from the sign-in work (#6, #67).
export const ACCOUNT = 'made-up-account-1';
export const ZONE = 'Europe/London';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// Test values only, so that the app can be tried. No value is approved: each one is [TBD] in the specification.
const MAX_OP_AGE = 24 * HOUR;
const MAX_UNITS_PER_OP = 1000;
export const SERVER_SETTINGS = { MAX_OP_AGE, CLOCK_SKEW: 2 * MINUTE, KEY_SLACK: HOUR, KEY_RETENTION: 26 * HOUR, MAX_UNITS_PER_OP, MAX_BODY_BYTES: 1000 };
const DEVICE_SETTINGS = { MAX_OP_AGE, MAX_UNITS_PER_OP, REMIND_AFTER: 12 * HOUR, FIRST_WAIT: 2000, LONGEST_WAIT: MINUTE };

/** What the app is told about the person. account: an opaque reference, not the id in the database. */
export const session = { account: 'made-up-person', zone: ZONE, test: true, settings: DEVICE_SETTINGS };
/** Each request names its account, as with real sign-in (src/signin/handler.mjs). */
export const principal = async (request) => (request.headers.get('x-account') === session.account ? { accountId: ACCOUNT } : null);
