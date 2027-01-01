-- A group that an operator has hidden (#165 part 6) is in force as a measure of 0019. Nobody new gets in and nothing new is counted for it;
-- who is in it can leave, and its owner can delete it.
CREATE TRIGGER measures_hide AFTER INSERT ON measures WHEN NEW.kind = 'GROUP_HIDDEN' BEGIN
  DELETE FROM group_invitations WHERE group_id = NEW.group_id;
END;
CREATE TRIGGER group_members_hidden BEFORE INSERT ON group_members
WHEN EXISTS (SELECT 1 FROM measures WHERE group_id = NEW.group_id AND kind = 'GROUP_HIDDEN' AND lifted_day IS NULL) BEGIN
  SELECT RAISE(ABORT, 'GROUP_HIDDEN');
END;
CREATE TRIGGER group_invitations_hidden BEFORE INSERT ON group_invitations
WHEN EXISTS (SELECT 1 FROM measures WHERE group_id = NEW.group_id AND kind = 'GROUP_HIDDEN' AND lifted_day IS NULL) BEGIN
  SELECT RAISE(ABORT, 'GROUP_HIDDEN');
END;
-- Answered as for somebody who isn't in the group, so that the app offers to keep the count for them alone.
CREATE TRIGGER ledger_group_hidden AFTER INSERT ON ledger WHEN NEW.kind = 'ADD' AND NEW.group_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM measures WHERE group_id = NEW.group_id AND kind = 'GROUP_HIDDEN' AND lifted_day IS NULL) BEGIN
  SELECT RAISE(ABORT, 'GROUP_MEMBERSHIP_INVALID');
END;
