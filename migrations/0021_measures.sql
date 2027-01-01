-- What an operator has done about a report (#165 part 6), why, and whether it was lifted again. Storing one does it, in the same statement,
-- so that there is never one without the other. A kind that lasts is in force until it is lifted.
CREATE TABLE measures (
  id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 32),
  kind TEXT NOT NULL,
  group_id TEXT REFERENCES groups (id),
  account_id TEXT REFERENCES accounts (id),
  day TEXT NOT NULL CHECK (day IS date(day)),
  why TEXT CHECK (length(why) BETWEEN 1 AND 500),   -- none if it was done again after a restore
  lifted_day TEXT CHECK (lifted_day IS date(lifted_day)),
  lifted_why TEXT CHECK (length(lifted_why) BETWEEN 1 AND 500),
  noted INTEGER NOT NULL DEFAULT 0 CHECK (noted IN (0, 1)),   -- 1 once the journal holds all of it
  CHECK (substr(kind, 1, 6) = 'GROUP_' OR substr(kind, 1, 8) = 'ACCOUNT_'),
  CHECK ((substr(kind, 1, 6) = 'GROUP_') = (group_id IS NOT NULL)),
  CHECK ((substr(kind, 1, 8) = 'ACCOUNT_') = (account_id IS NOT NULL)),
  CHECK (lifted_why IS NULL OR lifted_day IS NOT NULL)
) STRICT;
CREATE UNIQUE INDEX measures_once ON measures (kind, coalesce(group_id, account_id)) WHERE lifted_day IS NULL;
CREATE INDEX measures_group ON measures (group_id);
CREATE INDEX measures_account ON measures (account_id);

CREATE TRIGGER measures_done AFTER INSERT ON measures BEGIN
  UPDATE groups SET about = NULL WHERE id = NEW.group_id AND NEW.kind = 'GROUP_ABOUT';
  UPDATE groups SET name = 'Renamed group' WHERE id = NEW.group_id AND NEW.kind = 'GROUP_NAME';
  UPDATE accounts SET display_name = 'Renamed person' WHERE id = NEW.account_id AND NEW.kind = 'ACCOUNT_NAME';
END;
-- It is lifted once, and nothing else of it ever changes.
CREATE TRIGGER measures_fixed BEFORE UPDATE ON measures
WHEN NEW.id IS NOT OLD.id OR NEW.kind IS NOT OLD.kind OR NEW.group_id IS NOT OLD.group_id OR NEW.account_id IS NOT OLD.account_id
  OR NEW.day IS NOT OLD.day OR NEW.why IS NOT OLD.why
  OR (OLD.lifted_day IS NOT NULL AND (NEW.lifted_day IS NOT OLD.lifted_day OR NEW.lifted_why IS NOT OLD.lifted_why)) BEGIN
  SELECT RAISE(ABORT, 'MEASURE_FIXED');
END;
-- Words or a name can't come back while it is in force.
CREATE TRIGGER groups_about_held BEFORE UPDATE OF about ON groups
WHEN NEW.about IS NOT NULL AND EXISTS (SELECT 1 FROM measures WHERE group_id = OLD.id AND kind = 'GROUP_ABOUT' AND lifted_day IS NULL) BEGIN
  SELECT RAISE(ABORT, 'MEASURE_IN_FORCE');
END;
CREATE TRIGGER accounts_name_held BEFORE UPDATE OF display_name ON accounts
WHEN NEW.display_name IS NOT NULL AND NEW.display_name <> 'Renamed person' AND EXISTS (SELECT 1 FROM measures WHERE account_id = OLD.id AND kind = 'ACCOUNT_NAME' AND lifted_day IS NULL) BEGIN
  SELECT RAISE(ABORT, 'MEASURE_IN_FORCE');
END;
-- It goes with what it is about, and not before while it is in force. A neutral name of a group holds nothing back, so it only has to be told for a while.
CREATE TRIGGER measures_stay BEFORE DELETE ON measures WHEN OLD.lifted_day IS NULL AND OLD.kind <> 'GROUP_NAME'
  AND (EXISTS (SELECT 1 FROM groups WHERE id = OLD.group_id AND state = 'ACTIVE') OR EXISTS (SELECT 1 FROM accounts WHERE id = OLD.account_id AND state = 'ACTIVE')) BEGIN
  SELECT RAISE(ABORT, 'MEASURE_FIXED');
END;
CREATE TRIGGER groups_measures_go AFTER UPDATE OF state ON groups WHEN NEW.state = 'DELETING' BEGIN
  DELETE FROM measures WHERE group_id = NEW.id;
END;
CREATE TRIGGER accounts_measures_go AFTER UPDATE OF state ON accounts WHEN NEW.state = 'DELETING' BEGIN
  DELETE FROM measures WHERE account_id = NEW.id;
END;
