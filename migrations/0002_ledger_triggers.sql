-- Rules the database enforces on every ledger write (#83 scope 5, ADR-002 TD-03, TD-06, TD-07).
-- Every refusal is an explicit RAISE(ABORT), so OR IGNORE, OR REPLACE, OR FAIL and OR ROLLBACK cannot skip it.
-- Local SQLite only: RAISE() and conflict clauses inside triggers are not tested on D1.

CREATE TRIGGER accounts_create_counters AFTER INSERT ON accounts BEGIN
  INSERT INTO account_counters (account_id)
    SELECT NEW.id WHERE NOT EXISTS (SELECT 1 FROM account_counters WHERE account_id = NEW.id);
END;

CREATE TRIGGER salawat_type_no_update BEFORE UPDATE ON salawat_type BEGIN
  SELECT RAISE(ABORT, 'SALAWAT_TYPE_FIXED');
END;
CREATE TRIGGER salawat_type_no_delete BEFORE DELETE ON salawat_type BEGIN
  SELECT RAISE(ABORT, 'SALAWAT_TYPE_FIXED');
END;

-- WP2 adds the approved exception for a month fold and for account deletion.
CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger BEGIN
  SELECT RAISE(ABORT, 'LEDGER_APPEND_ONLY');
END;
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger BEGIN
  SELECT RAISE(ABORT, 'LEDGER_APPEND_ONLY');
END;

-- A key is live while accepted_at < expires_at. The accepting batch is: delete the key if expired, insert the
-- ledger row, insert the key.
CREATE TRIGGER ledger_no_live_duplicate BEFORE INSERT ON ledger
WHEN EXISTS (
  SELECT 1 FROM operation_keys
  WHERE account_id = NEW.account_id AND op_id = NEW.op_id AND expires_at > NEW.accepted_at
) BEGIN
  SELECT RAISE(ABORT, 'LEDGER_LIVE_DUPLICATE');
END;

-- One submission moves every counter, or nothing is stored.
CREATE TRIGGER ledger_count AFTER INSERT ON ledger BEGIN
  SELECT RAISE(ABORT, 'COUNTER_MISSING')
    WHERE NOT EXISTS (SELECT 1 FROM ledger_high_water)
      OR NOT EXISTS (SELECT 1 FROM global_counter)
      OR NOT EXISTS (SELECT 1 FROM account_counters WHERE account_id = NEW.account_id);
  -- Checked after the insert, so it also undoes an OR REPLACE of an accepted row.
  SELECT RAISE(ABORT, 'LEDGER_ID_NOT_INCREASING')
    WHERE NEW.id <= (SELECT last_id FROM ledger_high_water);

  INSERT INTO month_totals (attributed_month)
    SELECT NEW.attributed_month WHERE NOT EXISTS (SELECT 1 FROM month_totals WHERE attributed_month = NEW.attributed_month);
  SELECT RAISE(ABORT, 'COUNTER_NEGATIVE')
    WHERE (SELECT lifetime_units FROM account_counters WHERE account_id = NEW.account_id) + NEW.units < 0
      OR (SELECT accepted_units FROM month_totals WHERE attributed_month = NEW.attributed_month) + NEW.units < 0
      OR (SELECT gross_added_units - corrected_units FROM global_counter) + NEW.units < 0;

  UPDATE ledger_high_water SET last_id = NEW.id;
  UPDATE account_counters SET
    lifetime_units = lifetime_units + NEW.units,
    -- Only an ADD is activity, and the time never moves backwards.
    last_accepted_at = CASE WHEN NEW.kind = 'ADD' THEN max(coalesce(last_accepted_at, NEW.accepted_at), NEW.accepted_at) ELSE last_accepted_at END
    WHERE account_id = NEW.account_id;
  UPDATE global_counter SET
    gross_added_units = gross_added_units + max(NEW.units, 0),
    corrected_units = corrected_units + max(-NEW.units, 0);
  UPDATE month_totals SET
    accepted_units = accepted_units + NEW.units,
    accepted_rows = accepted_rows + 1,
    live_units = live_units + NEW.units,
    live_rows = live_rows + 1,
    gross_units = gross_units + max(NEW.units, 0),
    corrected_units = corrected_units + max(-NEW.units, 0)
    WHERE attributed_month = NEW.attributed_month;
END;
