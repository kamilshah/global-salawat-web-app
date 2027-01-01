-- Answering reports (#165 part 6): that a report is dealt with, and how often the second code of an operator was tried.
ALTER TABLE reports ADD COLUMN dealt_day TEXT CHECK (dealt_day IS date(dealt_day));
ALTER TABLE reports ADD COLUMN dealt_why TEXT CHECK (length(dealt_why) BETWEEN 1 AND 500) CHECK ((dealt_why IS NULL) = (dealt_day IS NULL));

CREATE TRIGGER reports_dealt_once BEFORE UPDATE OF dealt_day, dealt_why ON reports WHEN OLD.dealt_day IS NOT NULL BEGIN
  SELECT RAISE(ABORT, 'REPORT_FIXED');
END;
-- A report can't be lost before somebody has dealt with it.
CREATE TRIGGER reports_wait BEFORE DELETE ON reports WHEN OLD.dealt_day IS NULL BEGIN
  SELECT RAISE(ABORT, 'REPORT_WAITS');
END;

-- hour: of the clock, counted from 1970. Only operators have a row.
CREATE TABLE operator_tries (
  account_id TEXT NOT NULL PRIMARY KEY REFERENCES accounts (id),
  hour INTEGER NOT NULL,
  tries INTEGER NOT NULL CHECK (tries >= 1)
) STRICT;
CREATE TRIGGER accounts_tries_go AFTER UPDATE OF state ON accounts WHEN NEW.state = 'DELETING' BEGIN
  DELETE FROM operator_tries WHERE account_id = NEW.id;
END;
