-- "Remove and block" in a public group (#151, G-087): whoever is blocked can't join that group again with the same account.
-- ref is the one that the owner saw, so that a try sent again after a lost answer is known.
CREATE TABLE group_blocks (
  group_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts (id),
  ref TEXT NOT NULL,
  PRIMARY KEY (group_id, account_id)
) STRICT;

CREATE TRIGGER group_members_blocked BEFORE INSERT ON group_members
WHEN EXISTS (SELECT 1 FROM group_blocks WHERE group_id = NEW.group_id AND account_id = NEW.account_id) BEGIN
  SELECT RAISE(ABORT, 'GROUP_BLOCKED');
END;
CREATE TRIGGER groups_blocks_go AFTER UPDATE OF state ON groups WHEN NEW.state = 'DELETING' BEGIN
  DELETE FROM group_blocks WHERE group_id = NEW.id;
END;
CREATE TRIGGER accounts_blocks_go AFTER UPDATE OF state ON accounts WHEN NEW.state = 'DELETING' BEGIN
  DELETE FROM group_blocks WHERE account_id = NEW.id;
END;
