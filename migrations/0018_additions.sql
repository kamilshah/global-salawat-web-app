-- Counting without an account (#202, ADR-003). Made-up data only until the Owner decides otherwise.
-- One row for each number that somebody added, until its code ends. It doesn't say who: the units are at once "of nobody in
-- particular", in the pool of their month, as those of a deleted account are.
CREATE TABLE additions (
  code TEXT NOT NULL PRIMARY KEY CHECK (length(code) = 64 AND code NOT GLOB '*[^0-9a-f]*'),  -- the SHA-256 of the code of the phone
  units INTEGER NOT NULL CHECK (units >= 1),
  month TEXT NOT NULL CHECK (month IS strftime('%Y-%m', month || '-01')),  -- the one it was added to, in UTC, so that it is taken back from the same
  period INTEGER NOT NULL CHECK (period >= 1),  -- the running one of period_cohort: whether the shared total has changed since
  undone INTEGER NOT NULL DEFAULT 0 CHECK (undone IN (0, 1)),
  expires_at INTEGER NOT NULL  -- rounded up to the hour
) STRICT, WITHOUT ROWID;  -- a row number would keep the order in which they came
CREATE INDEX additions_end ON additions (expires_at, units);  -- with the units, for the ceiling

-- How many separate additions since the shared total last changed, without those taken back. Not people: nobody can tell how many they were.
CREATE TABLE addition_cohort (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  n INTEGER NOT NULL CHECK (n >= 0)
) STRICT;
INSERT INTO addition_cohort (id, n) VALUES (1, 0);

-- Explicit refusals, so that OR REPLACE and the like can't count a code again.
CREATE TRIGGER additions_once BEFORE INSERT ON additions BEGIN
  SELECT RAISE(ABORT, 'ADDITION_KNOWN') WHERE EXISTS (SELECT 1 FROM additions WHERE code = NEW.code);
  SELECT RAISE(ABORT, 'ADDITION_FIXED') WHERE NEW.undone = 1;
END;
CREATE TRIGGER additions_fixed BEFORE UPDATE ON additions
WHEN NOT (OLD.undone = 0 AND NEW.undone = 1 AND NEW.code = OLD.code AND NEW.units = OLD.units AND NEW.month = OLD.month AND NEW.period = OLD.period AND NEW.expires_at = OLD.expires_at) BEGIN
  SELECT RAISE(ABORT, 'ADDITION_FIXED');
END;

CREATE TRIGGER additions_count AFTER INSERT ON additions BEGIN
  SELECT RAISE(ABORT, 'COUNTER_MISSING')
    WHERE NOT EXISTS (SELECT 1 FROM global_counter) OR NOT EXISTS (SELECT 1 FROM addition_cohort);
  INSERT INTO month_totals (attributed_month)
    SELECT NEW.month WHERE NOT EXISTS (SELECT 1 FROM month_totals WHERE attributed_month = NEW.month);
  UPDATE global_counter SET gross_added_units = gross_added_units + NEW.units;
  UPDATE month_totals SET
    accepted_units = accepted_units + NEW.units,
    accepted_rows = accepted_rows + 1,
    gross_units = gross_units + NEW.units,
    pool_units = pool_units + NEW.units,
    pool_rows = pool_rows + 1
    WHERE attributed_month = NEW.month;
  UPDATE addition_cohort SET n = n + 1;
END;

-- Taking back is a row of its own in the month's numbers, as a correction is.
CREATE TRIGGER additions_take_back AFTER UPDATE ON additions BEGIN
  SELECT RAISE(ABORT, 'COUNTER_MISSING')
    WHERE NOT EXISTS (SELECT 1 FROM global_counter) OR NOT EXISTS (SELECT 1 FROM month_totals WHERE attributed_month = NEW.month)
      OR NOT EXISTS (SELECT 1 FROM period_cohort) OR NOT EXISTS (SELECT 1 FROM addition_cohort);
  UPDATE global_counter SET corrected_units = corrected_units + NEW.units;
  UPDATE month_totals SET
    accepted_units = accepted_units - NEW.units,
    accepted_rows = accepted_rows + 1,
    corrected_units = corrected_units + NEW.units,
    pool_units = pool_units - NEW.units,
    pool_rows = pool_rows + 1
    WHERE attributed_month = NEW.month;
  UPDATE addition_cohort SET n = n - 1 WHERE NEW.period = (SELECT period_id FROM period_cohort);
END;
