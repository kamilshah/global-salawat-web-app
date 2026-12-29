-- The published total of a public group (#151 scope 6). Made-up people only.
-- published_units is all of it that a member who is not an owner is ever told. fresh counts the different people who have stored a count
-- for the group since the value last changed: a number only, so that it stays right when one of them deletes their account.
CREATE TABLE group_figures (
  group_id TEXT NOT NULL PRIMARY KEY,
  period INTEGER NOT NULL DEFAULT 1 CHECK (period >= 1),
  fresh INTEGER NOT NULL DEFAULT 0 CHECK (fresh >= 0),
  published_units INTEGER CHECK (published_units >= 0),
  slot INTEGER                -- the start of the time slot in which it last changed, UTC milliseconds
) STRICT;
CREATE TABLE group_takes (
  group_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts (id),
  period INTEGER NOT NULL,    -- the last one in which they were counted among the fresh
  PRIMARY KEY (group_id, account_id)
) STRICT;
INSERT INTO group_figures (group_id) SELECT id FROM groups WHERE visibility = 'PUBLIC' AND state <> 'DELETING';

CREATE TRIGGER groups_figure AFTER INSERT ON groups WHEN NEW.visibility = 'PUBLIC' BEGIN
  INSERT INTO group_figures (group_id) VALUES (NEW.id);
END;
-- A correction is not taking part.
CREATE TRIGGER ledger_group_takes AFTER INSERT ON ledger WHEN NEW.kind = 'ADD' AND EXISTS (SELECT 1 FROM group_figures WHERE group_id = NEW.group_id) BEGIN
  UPDATE group_figures SET fresh = fresh + 1 WHERE group_id = NEW.group_id
    AND NOT EXISTS (SELECT 1 FROM group_takes t WHERE t.group_id = NEW.group_id AND t.account_id = NEW.account_id AND t.period >= group_figures.period);
  INSERT INTO group_takes (group_id, account_id, period) SELECT NEW.group_id, NEW.account_id, period FROM group_figures WHERE group_id = NEW.group_id
    ON CONFLICT (group_id, account_id) DO UPDATE SET period = excluded.period;
END;
CREATE TRIGGER groups_figure_goes AFTER UPDATE OF state ON groups WHEN NEW.state = 'DELETING' BEGIN
  DELETE FROM group_takes WHERE group_id = NEW.id;
  DELETE FROM group_figures WHERE group_id = NEW.id;
END;
CREATE TRIGGER accounts_takes_go AFTER UPDATE OF state ON accounts WHEN NEW.state = 'DELETING' BEGIN
  DELETE FROM group_takes WHERE account_id = NEW.id;
END;
