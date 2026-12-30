-- At most 10,000 a day from one person to one public group, unless they are one of its owners (#151, G-084). A test value.
-- A day is the date that the count is attributed to, in the person's zone. What was taken off the same day can be added again.
CREATE TRIGGER ledger_public_daily BEFORE INSERT ON ledger WHEN NEW.kind = 'ADD' AND NEW.group_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM group_members m JOIN groups g ON g.id = m.group_id WHERE g.id = NEW.group_id AND g.visibility = 'PUBLIC' AND m.account_id = NEW.account_id AND m.role <> 'OWNER') BEGIN
  SELECT RAISE(ABORT, 'GROUP_DAILY_LIMIT')
    WHERE NEW.units + (SELECT coalesce(sum(units), 0) FROM ledger
      WHERE group_id = NEW.group_id AND attributed_month = NEW.attributed_month AND attributed_local_date = NEW.attributed_local_date AND account_id = NEW.account_id) > 10000;
END;
