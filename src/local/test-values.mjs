// Test values only, for the app on one computer and for the private test site. No value is approved: each one is [TBD] in the specification.
// The app must never import this file.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const MAX_OP_AGE = 24 * HOUR;
const MAX_UNITS_PER_OP = 1000;
export const COUNT_SETTINGS = { MAX_OP_AGE, CLOCK_SKEW: 2 * MINUTE, KEY_SLACK: HOUR, KEY_RETENTION: 26 * HOUR, MAX_UNITS_PER_OP, MAX_BODY_BYTES: 1000 };
export const SIGN_IN_SETTINGS = { SIGN_IN_LASTS: 10 * MINUTE, SIGN_UP_LASTS: 15 * MINUTE, TERMS_VERSION: 'made-up-1', CONSENT_VERSION: 'draft-consent-1', MAX_BODY_BYTES: 1000 };
export const DELETE_CHUNK_ROWS = 100;
/** Two people are enough here, so that one person with two browsers can see it change. */
/** A test value, like all of them: how often the shared total can change on the test site. Its words say the same. */
export const SITE_PUB_INTERVAL = 15 * 60_000;
export const BATCH_SETTINGS = { PUB_INTERVAL: 1000, PUB_STEP: 10, PUB_MIN_DELTA: 10, PUB_MIN_CONTRIBUTORS: 2, PUB_MIN_TOTAL_CONTRIBUTORS: 2 };
/** Counting without an account (#202, ADR-003). A limit of the host comes on top, in wrangler.jsonc. */
export const ADDITION_SETTINGS = { MAX_UNITS: MAX_UNITS_PER_OP, RETRY_FOR: 24 * HOUR, CODE_SLACK: 2 * HOUR, CODE_KEPT: 26 * HOUR, DAY_CEILING: 50_000, MAX_BODY_BYTES: 1000, CLEAR_ROWS: 100, CLEAR_STEPS: 10 };
/** The version of the words that somebody without an account agrees to. Made up, like the words. */
export const ADDITION_WORDS = 'draft-1';
export const ADDITION_BATCH_SETTINGS = { PUB_INTERVAL: 24 * HOUR, PUB_STEP: 100, PUB_MIN_DELTA: 100, PUB_MIN_CONTRIBUTORS: 2, PUB_MIN_TOTAL_CONTRIBUTORS: 2, PUB_MIN_ADDITIONS: 5 };
export const TOTAL_SETTINGS = { TOTAL_MAX_AGE: 60 };
/** The published total of a public group: rounded to STEP, from MIN_PEOPLE (#151). */
export const GROUP_FIGURE_SETTINGS = { STEP: 100, MIN_PEOPLE: 5 };
export const GROUP_SETTINGS = { MAX_GROUPS: 10, MAX_MEMBERS: 20, MAX_LINKS: 5, MAX_PUBLIC_GROUPS: 50, WORDS_VERSION: 'draft-1', MAX_BODY_BYTES: 1000, MAX_TEXT_BODY_BYTES: 5000 };
/** What the app is told next to the account and its zone. */
export const ABOUT = { test: true, settings: { MAX_OP_AGE, MAX_UNITS_PER_OP, REMIND_AFTER: 12 * HOUR, FIRST_WAIT: 2000, LONGEST_WAIT: MINUTE } };
