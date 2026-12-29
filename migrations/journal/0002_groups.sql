-- Groups in the deletion journal (#134), as accounts in 0001: only an id and a month, and it only grows.
CREATE TABLE group_deletion_entries (
  group_id TEXT NOT NULL PRIMARY KEY,
  deletion_month TEXT NOT NULL CHECK (deletion_month IS strftime('%Y-%m', deletion_month || '-01'))
) STRICT;

CREATE TRIGGER group_deletion_entries_no_update BEFORE UPDATE ON group_deletion_entries BEGIN
  SELECT RAISE(ABORT, 'JOURNAL_APPEND_ONLY');
END;
CREATE TRIGGER group_deletion_entries_no_delete BEFORE DELETE ON group_deletion_entries BEGIN
  SELECT RAISE(ABORT, 'JOURNAL_APPEND_ONLY');
END;
-- OR REPLACE removes the old row without asking the trigger above.
CREATE TRIGGER group_deletion_entries_no_replace BEFORE INSERT ON group_deletion_entries
WHEN EXISTS (SELECT 1 FROM group_deletion_entries WHERE group_id = NEW.group_id AND deletion_month <> NEW.deletion_month) BEGIN
  SELECT RAISE(ABORT, 'JOURNAL_APPEND_ONLY');
END;
