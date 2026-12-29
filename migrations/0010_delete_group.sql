-- Deleting a group (#134; #57 TD-10). What people counted for it stays counted: each count leaves the group by moving its units inside
-- the group's counter, in the same statement (I2), and the group goes only once none is left.

-- What stays of a deleted group: enough to know it again after a restore, and so that a late repeat of its creation doesn't make it anew.
CREATE TABLE deleted_group_markers (
  id TEXT NOT NULL PRIMARY KEY,
  deletion_month TEXT NOT NULL
) STRICT;

-- The only way in which a stored row ever changes: from a group that is being deleted, and is in the journal, to none.
DROP TRIGGER ledger_no_update;
CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger
WHEN NEW.group_id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM groups WHERE id = OLD.group_id AND entry_stored = 1)
  OR NEW.id IS NOT OLD.id OR NEW.public_id IS NOT OLD.public_id OR NEW.account_id IS NOT OLD.account_id OR NEW.op_id IS NOT OLD.op_id
  OR NEW.salawat_type_id IS NOT OLD.salawat_type_id OR NEW.kind IS NOT OLD.kind OR NEW.units IS NOT OLD.units OR NEW.source IS NOT OLD.source
  OR NEW.accepted_at IS NOT OLD.accepted_at OR NEW.effective_at IS NOT OLD.effective_at OR NEW.occurred_local_date IS NOT OLD.occurred_local_date
  OR NEW.attributed_local_date IS NOT OLD.attributed_local_date OR NEW.attributed_month IS NOT OLD.attributed_month
  OR NEW.late_attribution IS NOT OLD.late_attribution OR NEW.corrected_submission_id IS NOT OLD.corrected_submission_id
  OR NEW.reason_code IS NOT OLD.reason_code BEGIN
  SELECT RAISE(ABORT, 'LEDGER_APPEND_ONLY');
END;
CREATE TRIGGER ledger_leaves_group AFTER UPDATE ON ledger BEGIN
  SELECT RAISE(ABORT, 'GROUP_COUNTER_MISSING') WHERE NOT EXISTS (SELECT 1 FROM group_counters WHERE group_id = OLD.group_id);
  UPDATE group_counters SET folded_units = folded_units + OLD.units WHERE group_id = OLD.group_id;
END;

DROP TRIGGER groups_ready_to_go;
CREATE TRIGGER groups_ready_to_go BEFORE DELETE ON groups
WHEN OLD.entry_stored = 0 OR EXISTS (SELECT 1 FROM ledger WHERE group_id = OLD.id) BEGIN
  SELECT RAISE(ABORT, 'GROUP_NOT_READY');
END;
CREATE TRIGGER groups_leave_a_marker AFTER DELETE ON groups BEGIN
  INSERT INTO deleted_group_markers (id, deletion_month) VALUES (OLD.id, OLD.deletion_month);
END;
CREATE TRIGGER groups_never_again BEFORE INSERT ON groups WHEN EXISTS (SELECT 1 FROM deleted_group_markers WHERE id = NEW.id) BEGIN
  SELECT RAISE(ABORT, 'GROUP_DELETED');
END;
