// The two calls the app makes on its database, over a D1 binding. Same answers and the same errors as local.mjs. D1 stores a
// batch as a whole or not at all.
import { StorageBusyError } from './local.mjs';

// D1 puts its own words around an error of the database: "D1_ERROR: ACCOUNT_DELETING: SQLITE_CONSTRAINT (extended: …)".
const WRAPPED = /^(?:D1_ERROR: )?([\s\S]*?)(?:: (SQLITE_[A-Z]+)(?: \(extended: \w+\))?)?$/;
// Faults of D1 itself that pass, or end when a limit starts again or the Owner acts. A request can be sent again after them:
// https://developers.cloudflare.com/d1/observability/debug-d1/ (read 28 Dec 2026).
const PASSING = /^(?:Your account has exceeded D1's |Exceeded maximum DB size|D1 DB |D1 DB's |Internal error |Network connection lost|Replica disconnected|Cannot resolve D1 DB|Can't read from request stream)/;

function plain(error) {
  const [, message, code] = WRAPPED.exec(error.message);
  if (code === 'SQLITE_BUSY' || (!code && PASSING.test(message))) return new StorageBusyError('storage is busy', { cause: error });
  return new Error(message, { cause: error });
}

export function d1Database(d1) {
  const ready = ([sql, ...values]) => d1.prepare(sql).bind(...values);
  const run = async (work) => {
    try {
      return await work();
    } catch (error) {
      throw plain(error);
    }
  };
  return {
    all: (...statement) => run(async () => (await ready(statement).all()).results),
    /** statements: [[sql, ...values], ...]. All of them are stored, or none. */
    batch: (statements) => run(async () => { await d1.batch(statements.map(ready)); }),
  };
}
