-- The last published value of the public total, and what it was made of (#121; #57 TD-07, TD-09, §9). One row, so that the
-- value and its basis can't come apart. All of it but published_units is internal and never leaves the server.
CREATE TABLE publication_basis (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  slot INTEGER,               -- the start of the time slot of the batch, UTC milliseconds
  gross_added_units INTEGER,
  corrected_units INTEGER,
  exact_units INTEGER,
  published_units INTEGER,    -- the public number: exact_units rounded down to a step
  step INTEGER,
  ended_period INTEGER,       -- the period of people that it ended: whoever took part in that one or before counts no more
  CHECK (coalesce(slot, gross_added_units, corrected_units, exact_units, published_units, step, ended_period) IS NULL
    OR (slot > 0 AND step > 0 AND ended_period >= 1 AND corrected_units >= 0 AND exact_units >= 0 AND exact_units = gross_added_units - corrected_units
      AND published_units = exact_units / step * step) IS 1)
) STRICT;
INSERT INTO publication_basis (id) VALUES (1); -- nothing published yet

-- Nobody can enter a public number by hand: it is only ever made of the counters as they are.
CREATE TRIGGER publication_basis_exact BEFORE UPDATE ON publication_basis
WHEN NOT EXISTS (SELECT 1 FROM global_counter WHERE gross_added_units = NEW.gross_added_units AND corrected_units = NEW.corrected_units) BEGIN
  SELECT RAISE(ABORT, 'PUBLICATION_NOT_EXACT');
END;
-- Nor by another way: the row is only ever changed. A replacement is an insert too.
CREATE TRIGGER publication_basis_once BEFORE INSERT ON publication_basis BEGIN
  SELECT RAISE(ABORT, 'PUBLICATION_STAYS');
END;
CREATE TRIGGER publication_basis_stays BEFORE DELETE ON publication_basis BEGIN
  SELECT RAISE(ABORT, 'PUBLICATION_STAYS');
END;

-- The last batch. A slot is used once, whatever came of it.
CREATE TABLE publication_run (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  last_slot INTEGER NOT NULL,
  run TEXT,                   -- a random name of the batch, so that it knows its own work
  outcome TEXT                -- PUBLISHED, NOT_YET, or the fixed name of a fault
) STRICT;
INSERT INTO publication_run (id, last_slot) VALUES (1, 0);
