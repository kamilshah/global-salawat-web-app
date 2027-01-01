-- What an operator has done, and lifted (#165 part 6), so that restoring the main database undoes nothing of it. Only ids, what it was and
-- the month; never a name or a reason. Unlike deletions these go again, once the app no longer holds them: see src/operator/measures.mjs.
-- action: the kind of the measure, or LIFTED. target: the id of the group or the account.
CREATE TABLE measure_entries (
  measure_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  month TEXT NOT NULL CHECK (month IS strftime('%Y-%m', month || '-01')),
  PRIMARY KEY (measure_id, action)
) STRICT;

CREATE TRIGGER measure_entries_no_update BEFORE UPDATE ON measure_entries BEGIN
  SELECT RAISE(ABORT, 'JOURNAL_APPEND_ONLY');
END;
