-- Deleting an account (#120; #57 TD-10). The database itself guarantees that a counted unit never disappears with its person:
-- a row can leave the ledger only by moving its units to the pool of its month, in the same statement.

ALTER TABLE accounts ADD COLUMN state TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (state IN ('ACTIVE', 'DELETING'));
ALTER TABLE accounts ADD COLUMN deletion_reason TEXT CHECK (deletion_reason = 'USER') CHECK ((state = 'DELETING') = (deletion_reason IS NOT NULL));
-- Set once, when the deletion starts, so that every attempt writes the same entry into the journal.
ALTER TABLE accounts ADD COLUMN deletion_month TEXT
  CHECK (deletion_month IS strftime('%Y-%m', deletion_month || '-01')) CHECK ((state = 'DELETING') = (deletion_month IS NOT NULL));
-- 1 once the journal has confirmed its entry. Until then nothing of the account may be removed.
ALTER TABLE accounts ADD COLUMN entry_stored INTEGER NOT NULL DEFAULT 0 CHECK (entry_stored IN (0, 1)) CHECK (entry_stored = 0 OR state = 'DELETING');

-- Net units, so none of these has a check on its sign (ADR-002 I4).
ALTER TABLE account_counters ADD COLUMN folded_units INTEGER NOT NULL DEFAULT 0;  -- of this account, no longer in the ledger
ALTER TABLE month_totals ADD COLUMN pool_units INTEGER NOT NULL DEFAULT 0;        -- of deleted accounts, without saying whose
ALTER TABLE month_totals ADD COLUMN pool_rows INTEGER NOT NULL DEFAULT 0 CHECK (pool_rows >= 0);

-- What stays of a deleted account: enough to tell its other devices, and to delete it again after a restore.
CREATE TABLE deleted_accounts (
  id TEXT NOT NULL PRIMARY KEY,
  ref TEXT UNIQUE,
  deletion_month TEXT NOT NULL
) STRICT;

CREATE TRIGGER accounts_deletion_is_final BEFORE UPDATE OF state, deletion_reason, deletion_month, entry_stored ON accounts
WHEN OLD.state = 'DELETING' AND (NEW.state <> 'DELETING' OR NEW.deletion_month <> OLD.deletion_month OR NEW.entry_stored < OLD.entry_stored) BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_DELETING');
END;

CREATE TRIGGER ledger_active_account BEFORE INSERT ON ledger
WHEN EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND state <> 'ACTIVE') BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_DELETING');
END;
CREATE TRIGGER sessions_active_account BEFORE INSERT ON sessions
WHEN EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND state <> 'ACTIVE') BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_DELETING');
END;

DROP TRIGGER ledger_no_delete;
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger
WHEN NOT EXISTS (SELECT 1 FROM accounts WHERE id = OLD.account_id AND entry_stored = 1) BEGIN
  SELECT RAISE(ABORT, 'LEDGER_APPEND_ONLY');
END;
CREATE TRIGGER ledger_to_pool AFTER DELETE ON ledger BEGIN
  SELECT RAISE(ABORT, 'COUNTER_MISSING')
    WHERE NOT EXISTS (SELECT 1 FROM month_totals WHERE attributed_month = OLD.attributed_month)
      OR NOT EXISTS (SELECT 1 FROM account_counters WHERE account_id = OLD.account_id);
  UPDATE month_totals SET
    live_units = live_units - OLD.units,
    live_rows = live_rows - 1,
    pool_units = pool_units + OLD.units,
    pool_rows = pool_rows + 1
    WHERE attributed_month = OLD.attributed_month;
  UPDATE account_counters SET folded_units = folded_units + OLD.units WHERE account_id = OLD.account_id;
END;

CREATE TRIGGER accounts_ready_to_go BEFORE DELETE ON accounts
WHEN OLD.entry_stored = 0 OR EXISTS (SELECT 1 FROM ledger WHERE account_id = OLD.id) BEGIN
  SELECT RAISE(ABORT, 'ACCOUNT_NOT_READY');
END;
CREATE TRIGGER accounts_leave_a_marker AFTER DELETE ON accounts BEGIN
  INSERT INTO deleted_accounts (id, ref, deletion_month) VALUES (OLD.id, OLD.ref, OLD.deletion_month);
END;
