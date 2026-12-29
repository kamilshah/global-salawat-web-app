-- Private groups by invitation (#134; ADR-002 TD-08). The database itself guarantees that a group in use has an owner, that a count
-- for a group is of a member, and that a group's total is what was counted for it (I2: total = folded + still in the ledger).
-- Explicit refusals, as in 0002. Names are of made-up people only until the documents of #52 and #53 are settled (GR-1).

-- What members of the person's groups see. Everybody is asked at sign-up (GR-2); empty for who signed up before, until they are asked.
ALTER TABLE accounts ADD COLUMN display_name TEXT CHECK (length(display_name) BETWEEN 1 AND 40) CHECK (display_name = trim(display_name));

-- NEW only within the batch that creates it: it comes into use once it has its owner.
CREATE TABLE groups (
  id TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40) CHECK (name = trim(name)),
  created_day TEXT NOT NULL CHECK (created_day IS date(created_day)),
  state TEXT NOT NULL DEFAULT 'NEW' CHECK (state IN ('NEW', 'ACTIVE', 'DELETING')),
  -- As for accounts (0006): set once, and 1 once the journal has confirmed its entry.
  deletion_month TEXT CHECK (deletion_month IS strftime('%Y-%m', deletion_month || '-01')),
  entry_stored INTEGER NOT NULL DEFAULT 0 CHECK (entry_stored IN (0, 1)),
  CHECK ((state = 'DELETING') = (deletion_month IS NOT NULL)),
  CHECK (entry_stored = 0 OR state = 'DELETING')
) STRICT;

-- ref: what the app is told in place of the account. It is another one in each group, so that nobody can be followed between groups.
CREATE TABLE group_members (
  group_id TEXT NOT NULL REFERENCES groups (id),
  account_id TEXT NOT NULL REFERENCES accounts (id),
  ref TEXT NOT NULL UNIQUE CHECK (length(ref) = 32),
  role TEXT NOT NULL CHECK (role IN ('OWNER', 'MEMBER')),
  may_invite INTEGER NOT NULL CHECK (may_invite IN (0, 1)),
  joined_day TEXT NOT NULL CHECK (joined_day IS date(joined_day)),
  words_version TEXT NOT NULL,   -- of what the person was told that members see
  PRIMARY KEY (group_id, account_id)
) STRICT;
CREATE INDEX group_members_account ON group_members (account_id);

-- A link itself is never stored, only its SHA-256.
CREATE TABLE group_invitations (
  token_hash TEXT NOT NULL PRIMARY KEY CHECK (length(token_hash) = 64),
  group_id TEXT NOT NULL REFERENCES groups (id),
  ends_at INTEGER NOT NULL       -- the first moment at which it is refused
) STRICT;
CREATE INDEX group_invitations_group ON group_invitations (group_id);
CREATE INDEX group_invitations_ends ON group_invitations (ends_at);

CREATE TABLE group_counters (
  group_id TEXT NOT NULL PRIMARY KEY REFERENCES groups (id),
  total_units INTEGER NOT NULL DEFAULT 0 CHECK (total_units >= 0),
  folded_units INTEGER NOT NULL DEFAULT 0,  -- no longer in the ledger under this group. Net, so without a check on its sign (I4)
  last_accepted_at INTEGER
) STRICT;

CREATE INDEX ledger_group ON ledger (group_id, attributed_month) WHERE group_id IS NOT NULL;

-- Groups.
CREATE TRIGGER groups_start BEFORE INSERT ON groups BEGIN
  SELECT RAISE(ABORT, 'GROUP_STARTS_NEW') WHERE NEW.state <> 'NEW';
  SELECT RAISE(ABORT, 'GROUP_EXISTS') WHERE EXISTS (SELECT 1 FROM groups WHERE id = NEW.id);
END;
CREATE TRIGGER groups_counter AFTER INSERT ON groups BEGIN
  INSERT INTO group_counters (group_id) VALUES (NEW.id);
END;
CREATE TRIGGER groups_fixed BEFORE UPDATE OF id ON groups BEGIN
  SELECT RAISE(ABORT, 'GROUP_FIXED');
END;
CREATE TRIGGER groups_state BEFORE UPDATE OF state, deletion_month, entry_stored ON groups BEGIN
  SELECT RAISE(ABORT, 'GROUP_NEEDS_OWNER')
    WHERE OLD.state = 'NEW' AND NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = OLD.id AND role = 'OWNER');
  -- Never back, and one month. A half-made deletion is refused by the checks of the table.
  SELECT RAISE(ABORT, 'GROUP_DELETING')
    WHERE (NEW.state = 'NEW' AND OLD.state <> 'NEW')
      OR (OLD.state = 'DELETING' AND (NEW.state <> 'DELETING' OR NEW.deletion_month <> OLD.deletion_month OR NEW.entry_stored < OLD.entry_stored));
END;
-- From the first step of a deletion nobody sees the group any more.
CREATE TRIGGER groups_close AFTER UPDATE OF state ON groups WHEN NEW.state = 'DELETING' BEGIN
  DELETE FROM group_members WHERE group_id = NEW.id;
  DELETE FROM group_invitations WHERE group_id = NEW.id;
END;
-- Replaced by the migration that lets a group go once its counts are safe.
CREATE TRIGGER groups_ready_to_go BEFORE DELETE ON groups BEGIN
  SELECT RAISE(ABORT, 'GROUP_NOT_READY');
END;

-- Members and links.
CREATE TRIGGER group_members_join BEFORE INSERT ON group_members BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_DELETING') WHERE EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND state <> 'ACTIVE');
  SELECT RAISE(ABORT, 'NAME_MISSING') WHERE EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND display_name IS NULL);
  SELECT RAISE(ABORT, 'GROUP_NOT_ACTIVE')
    WHERE NOT EXISTS (SELECT 1 FROM groups WHERE id = NEW.group_id AND (state = 'ACTIVE' OR (state = 'NEW' AND NEW.role = 'OWNER')));
  SELECT RAISE(ABORT, 'MEMBER_EXISTS')
    WHERE EXISTS (SELECT 1 FROM group_members WHERE (group_id = NEW.group_id AND account_id = NEW.account_id) OR ref = NEW.ref);
END;
CREATE TRIGGER group_members_fixed BEFORE UPDATE OF group_id, account_id, ref, joined_day, words_version ON group_members BEGIN
  SELECT RAISE(ABORT, 'MEMBER_FIXED');
END;
-- Asked of each row, so two owners who go in one statement are refused too.
CREATE TRIGGER group_members_owner_stays BEFORE DELETE ON group_members
WHEN OLD.role = 'OWNER' AND EXISTS (SELECT 1 FROM groups WHERE id = OLD.group_id AND state = 'ACTIVE')
  AND NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = OLD.group_id AND role = 'OWNER' AND account_id <> OLD.account_id) BEGIN
  SELECT RAISE(ABORT, 'GROUP_NEEDS_OWNER');
END;
CREATE TRIGGER group_members_owner_steps_down BEFORE UPDATE OF role ON group_members
WHEN OLD.role = 'OWNER' AND NEW.role <> 'OWNER'
  AND NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = OLD.group_id AND role = 'OWNER' AND account_id <> OLD.account_id) BEGIN
  SELECT RAISE(ABORT, 'GROUP_NEEDS_OWNER');
END;
CREATE TRIGGER group_invitations_active BEFORE INSERT ON group_invitations
WHEN NOT EXISTS (SELECT 1 FROM groups WHERE id = NEW.group_id AND state = 'ACTIVE') BEGIN
  SELECT RAISE(ABORT, 'GROUP_NOT_ACTIVE');
END;
-- An account that is being deleted leaves its groups and loses its name in the same statement, or isn't deleted while it is the only owner of one (G-075).
CREATE TRIGGER accounts_leave_groups AFTER UPDATE OF state ON accounts WHEN NEW.state = 'DELETING' BEGIN
  DELETE FROM group_members WHERE account_id = NEW.id;
  UPDATE accounts SET display_name = NULL WHERE id = NEW.id;
END;
CREATE TRIGGER accounts_keep_name BEFORE UPDATE OF display_name ON accounts
WHEN NEW.display_name IS NULL AND EXISTS (SELECT 1 FROM group_members WHERE account_id = OLD.id) BEGIN
  SELECT RAISE(ABORT, 'NAME_MISSING');
END;

-- Counts. After the insert, so that every BEFORE rule speaks first: a repeat has to be told that it is one, even if the person has
-- left since. A correction needs no membership; its group is the original's (0004).
CREATE TRIGGER ledger_group_count AFTER INSERT ON ledger WHEN NEW.group_id IS NOT NULL BEGIN
  SELECT RAISE(ABORT, 'GROUP_MEMBERSHIP_INVALID')
    WHERE NEW.kind = 'ADD' AND NOT EXISTS (
      SELECT 1 FROM group_members JOIN groups ON groups.id = group_members.group_id
      WHERE group_members.group_id = NEW.group_id AND account_id = NEW.account_id AND state = 'ACTIVE'
    );
  SELECT RAISE(ABORT, 'GROUP_COUNTER_MISSING') WHERE NOT EXISTS (SELECT 1 FROM group_counters WHERE group_id = NEW.group_id);
  UPDATE group_counters SET
    total_units = total_units + NEW.units,
    last_accepted_at = CASE WHEN NEW.kind = 'ADD' THEN max(coalesce(last_accepted_at, NEW.accepted_at), NEW.accepted_at) ELSE last_accepted_at END
    WHERE group_id = NEW.group_id;
END;
-- A row leaves only with its account (0006). The group keeps its units.
CREATE TRIGGER ledger_group_keeps AFTER DELETE ON ledger WHEN OLD.group_id IS NOT NULL BEGIN
  SELECT RAISE(ABORT, 'GROUP_COUNTER_MISSING') WHERE NOT EXISTS (SELECT 1 FROM group_counters WHERE group_id = OLD.group_id);
  UPDATE group_counters SET folded_units = folded_units + OLD.units WHERE group_id = OLD.group_id;
END;
