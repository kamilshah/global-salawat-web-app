-- Core counting tables (#83, ADR-002, interface sheet v0.1). Local SQLite only; D1 behaviour is not tested.
-- Instants are UTC milliseconds, dates are YYYY-MM-DD, months are YYYY-MM, booleans are 0 or 1.
-- Counter, append-only and id-order triggers are in the next migration. Nothing may write to the ledger before it.

CREATE TABLE accounts (
  id TEXT NOT NULL PRIMARY KEY,
  zone TEXT NOT NULL,            -- IANA zone at creation
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE timezone_history (
  account_id TEXT NOT NULL REFERENCES accounts (id),
  effective_from INTEGER NOT NULL,
  zone TEXT NOT NULL,
  PRIMARY KEY (account_id, effective_from)
) STRICT;

-- One platform type, fixed. The code is a neutral identifier, not Salawat text.
CREATE TABLE salawat_type (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  code TEXT NOT NULL CHECK (code = 'default')
) STRICT;
INSERT INTO salawat_type (id, code) VALUES (1, 'default');

-- One row per accepted submission. op_id is not unique here: operation_keys makes a live key count once (#83 Q-1).
CREATE TABLE ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts (id),
  op_id TEXT NOT NULL,
  salawat_type_id INTEGER NOT NULL REFERENCES salawat_type (id),
  kind TEXT NOT NULL,            -- ADD or CORRECTION, enforced with the sign of units below
  units INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('TAP', 'MANUAL', 'MIXED')),
  group_id TEXT,                 -- reference contract only; group tables are #42
  accepted_at INTEGER NOT NULL,
  effective_at INTEGER NOT NULL,
  occurred_local_date TEXT NOT NULL CHECK (occurred_local_date IS date(occurred_local_date)),
  attributed_local_date TEXT NOT NULL CHECK (attributed_local_date IS date(attributed_local_date)),
  attributed_month TEXT NOT NULL,
  late_attribution INTEGER NOT NULL CHECK (late_attribution IN (0, 1)),
  corrected_submission_id INTEGER,  -- deliberately not a foreign key (TD-06)
  reason_code TEXT,
  CHECK ((kind = 'ADD' AND units > 0) OR (kind = 'CORRECTION' AND units < 0)),
  CHECK ((kind = 'CORRECTION') = (corrected_submission_id IS NOT NULL)),
  CHECK (kind = 'CORRECTION' OR reason_code IS NULL),
  CHECK (attributed_month = substr(attributed_local_date, 1, 7))
) STRICT;
CREATE INDEX ledger_account_op ON ledger (account_id, op_id);

-- Duplicate check and the original response, before any month fold.
CREATE TABLE operation_keys (
  account_id TEXT NOT NULL REFERENCES accounts (id),
  op_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  submission_id INTEGER NOT NULL,
  accepted_at INTEGER NOT NULL,
  attributed_local_date TEXT NOT NULL CHECK (attributed_local_date IS date(attributed_local_date)),
  attributed_month TEXT NOT NULL,
  late_attribution INTEGER NOT NULL CHECK (late_attribution IN (0, 1)),
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, op_id),
  CHECK (attributed_month = substr(attributed_local_date, 1, 7)),
  CHECK (expires_at > accepted_at)
) STRICT;

CREATE TABLE account_counters (
  account_id TEXT NOT NULL PRIMARY KEY REFERENCES accounts (id),
  lifetime_units INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_units >= 0),
  last_accepted_at INTEGER
) STRICT;

CREATE TABLE global_counter (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  gross_added_units INTEGER NOT NULL DEFAULT 0,  -- never negative: at least corrected_units, below
  corrected_units INTEGER NOT NULL DEFAULT 0 CHECK (corrected_units >= 0),
  CHECK (corrected_units <= gross_added_units)
) STRICT;
INSERT INTO global_counter (id) VALUES (1);

-- live_* can be negative while a month is folded, so it has no CHECK (I4).
CREATE TABLE month_totals (
  attributed_month TEXT NOT NULL PRIMARY KEY,
  accepted_units INTEGER NOT NULL DEFAULT 0 CHECK (accepted_units >= 0),
  accepted_rows INTEGER NOT NULL DEFAULT 0 CHECK (accepted_rows >= 0),
  live_units INTEGER NOT NULL DEFAULT 0,
  live_rows INTEGER NOT NULL DEFAULT 0,
  gross_units INTEGER NOT NULL DEFAULT 0 CHECK (gross_units >= 0),
  corrected_units INTEGER NOT NULL DEFAULT 0 CHECK (corrected_units >= 0)
) STRICT;

-- The highest ledger id ever used. Read and raised by the triggers in the next migration.
CREATE TABLE ledger_high_water (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  last_id INTEGER NOT NULL CHECK (last_id >= 0)
) STRICT;
INSERT INTO ledger_high_water (id, last_id) VALUES (1, 0);
