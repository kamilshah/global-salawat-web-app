-- So that a group's total, which leaves out what others counted since the day began (#184), reads only the rows of that day,
-- and not all that the group has ever held.
CREATE INDEX ledger_group_accepted ON ledger (group_id, accepted_at) WHERE group_id IS NOT NULL;
