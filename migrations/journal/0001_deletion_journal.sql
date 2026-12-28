-- The deletion journal: a database of its own, so that restoring the main one can't bring a deleted account back unnoticed
-- (#57 TD-18, G-071). It only grows. Nothing here says who somebody was.
CREATE TABLE deletion_entries (
  account_id TEXT NOT NULL PRIMARY KEY,
  deletion_month TEXT NOT NULL CHECK (deletion_month IS strftime('%Y-%m', deletion_month || '-01'))
) STRICT;

CREATE TRIGGER deletion_entries_no_update BEFORE UPDATE ON deletion_entries BEGIN
  SELECT RAISE(ABORT, 'JOURNAL_APPEND_ONLY');
END;
CREATE TRIGGER deletion_entries_no_delete BEFORE DELETE ON deletion_entries BEGIN
  SELECT RAISE(ABORT, 'JOURNAL_APPEND_ONLY');
END;
-- OR REPLACE removes the old row without asking the trigger above.
CREATE TRIGGER deletion_entries_no_replace BEFORE INSERT ON deletion_entries
WHEN EXISTS (SELECT 1 FROM deletion_entries WHERE account_id = NEW.account_id AND deletion_month <> NEW.deletion_month) BEGIN
  SELECT RAISE(ABORT, 'JOURNAL_APPEND_ONLY');
END;
