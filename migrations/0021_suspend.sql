-- Suspending an account, and telling people that their group was deleted (#165 part 6), as measures of 0019.
-- A suspended person is in no group and nothing is stored for them; they can still read their own counts and delete their account.
CREATE TRIGGER measures_suspend AFTER INSERT ON measures WHEN NEW.kind = 'ACCOUNT_SUSPENDED' BEGIN
  DELETE FROM group_members WHERE account_id = NEW.account_id;   -- refused while they are the only owner of one (0009)
END;
CREATE TRIGGER group_members_suspended BEFORE INSERT ON group_members
WHEN EXISTS (SELECT 1 FROM measures WHERE account_id = NEW.account_id AND kind = 'ACCOUNT_SUSPENDED' AND lifted_day IS NULL) BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_SUSPENDED');
END;
CREATE TRIGGER ledger_suspended BEFORE INSERT ON ledger
WHEN EXISTS (SELECT 1 FROM measures WHERE account_id = NEW.account_id AND kind = 'ACCOUNT_SUSPENDED' AND lifted_day IS NULL) BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_SUSPENDED');
END;

-- That a group was deleted is told to each person who was in it, as often as it happens. Like a neutral name of a group it holds nothing back.
DROP INDEX measures_once;
CREATE UNIQUE INDEX measures_once ON measures (kind, coalesce(group_id, account_id)) WHERE lifted_day IS NULL AND kind <> 'ACCOUNT_GROUP_DELETED';
DROP TRIGGER measures_stay;
CREATE TRIGGER measures_stay BEFORE DELETE ON measures WHEN OLD.lifted_day IS NULL AND OLD.kind NOT IN ('GROUP_NAME', 'ACCOUNT_GROUP_DELETED')
  AND (EXISTS (SELECT 1 FROM groups WHERE id = OLD.group_id AND state = 'ACTIVE') OR EXISTS (SELECT 1 FROM accounts WHERE id = OLD.account_id AND state = 'ACTIVE')) BEGIN
  SELECT RAISE(ABORT, 'MEASURE_FIXED');
END;
