// The two calls the app makes on its database, over local SQLite. They have the shape of D1's prepared statements and
// batch(), so application code never opens a transaction itself. d1.mjs gives the same two calls over D1.
const BUSY = 5; // SQLITE_BUSY, the low byte of node:sqlite's errcode

export class StorageBusyError extends Error {}

export function localDatabase(sqlite) {
  const run = (work) => {
    try {
      return work();
    } catch (error) {
      if ((error.errcode & 0xff) === BUSY) throw new StorageBusyError('storage is busy');
      throw error;
    }
  };
  return {
    all: async (sql, ...values) => run(() => sqlite.prepare(sql).all(...values)),
    /** statements: [[sql, ...values], ...]. All of them are stored, or none. */
    batch: async (statements) => run(() => {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        for (const [sql, ...values] of statements) sqlite.prepare(sql).run(...values);
        sqlite.exec('COMMIT');
      } catch (error) {
        if (sqlite.isTransaction) sqlite.exec('ROLLBACK');
        throw error;
      }
    }),
  };
}
