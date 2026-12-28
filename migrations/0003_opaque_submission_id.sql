-- The only submission id that may leave the server (#84). ledger.id counts everyone's submissions, so returning it
-- would show a user how many others took part. public_id is a random version 4 UUID made by the server.
-- SQLite cannot add a required or UNIQUE column to an existing table, so an index and triggers enforce both.
-- Explicit refusals, as in 0002: with an index alone, OR REPLACE would delete an accepted row.

ALTER TABLE ledger ADD COLUMN public_id TEXT;
CREATE UNIQUE INDEX ledger_public_id_unique ON ledger (public_id);
ALTER TABLE operation_keys ADD COLUMN public_id TEXT;
CREATE UNIQUE INDEX operation_keys_public_id_unique ON operation_keys (public_id);

CREATE TRIGGER ledger_public_id BEFORE INSERT ON ledger BEGIN
  SELECT RAISE(ABORT, 'PUBLIC_ID_INVALID')
    WHERE NEW.public_id IS NULL
      OR NEW.public_id NOT GLOB '????????-????-4???-[89ab]???-????????????'
      OR replace(NEW.public_id, '-', '') GLOB '*[^0-9a-f]*';
  SELECT RAISE(ABORT, 'PUBLIC_ID_REUSED')
    WHERE EXISTS (SELECT 1 FROM ledger WHERE public_id = NEW.public_id);
END;

-- A key belongs to the ledger row accepted with it. An expired key is deleted first, never replaced.
CREATE TRIGGER operation_keys_own_row BEFORE INSERT ON operation_keys BEGIN
  SELECT RAISE(ABORT, 'KEY_EXISTS')
    WHERE EXISTS (SELECT 1 FROM operation_keys WHERE account_id = NEW.account_id AND op_id = NEW.op_id);
  SELECT RAISE(ABORT, 'KEY_WITHOUT_LEDGER_ROW')
    WHERE NOT EXISTS (
      SELECT 1 FROM ledger
      WHERE id = NEW.submission_id AND account_id = NEW.account_id AND op_id = NEW.op_id
        AND public_id = NEW.public_id AND accepted_at = NEW.accepted_at
    );
END;
