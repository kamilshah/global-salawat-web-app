-- Sign-in, the 18+ confirmation and sessions (#112). No name, email address, birth date or device detail is kept.
-- Days are UTC. A token itself is never stored, only its SHA-256, so a copy of this database signs nobody in.

-- What the app is told in place of accounts.id. Accounts made by sign-up always have one. SQLite can't add a required column.
ALTER TABLE accounts ADD COLUMN ref TEXT;
UPDATE accounts SET ref = lower(hex(randomblob(16)));
CREATE UNIQUE INDEX accounts_ref_unique ON accounts (ref);

-- sub: Google's own id for the account. One person has one account, and the other way round.
CREATE TABLE sign_in_identities (
  sub TEXT NOT NULL PRIMARY KEY CHECK (length(sub) BETWEEN 1 AND 255),
  account_id TEXT NOT NULL UNIQUE REFERENCES accounts (id)
) STRICT;

-- That a person said they are 18 or over, and when (G-051). Not an age check, and nothing about their age.
CREATE TABLE adult_confirmations (
  account_id TEXT NOT NULL PRIMARY KEY REFERENCES accounts (id),
  confirmed_at INTEGER NOT NULL,
  terms_version TEXT NOT NULL
) STRICT;

-- Days, not times, so that it does not record each opening of the app.
CREATE TABLE sessions (
  token_hash TEXT NOT NULL PRIMARY KEY CHECK (length(token_hash) = 64),
  account_id TEXT NOT NULL REFERENCES accounts (id),
  created_day TEXT NOT NULL CHECK (created_day IS date(created_day)),
  renewed_day TEXT NOT NULL CHECK (renewed_day IS date(renewed_day)),
  ends_day TEXT NOT NULL CHECK (ends_day IS date(ends_day)),   -- the first day on which it is refused
  CHECK (ends_day > renewed_day)
) STRICT;
CREATE INDEX sessions_account ON sessions (account_id);
CREATE INDEX sessions_ends ON sessions (ends_day);

-- Somebody new, between Google and Continue. Held for minutes, and refused once ended.
CREATE TABLE started_sign_ups (
  token_hash TEXT NOT NULL PRIMARY KEY CHECK (length(token_hash) = 64),
  sub TEXT NOT NULL CHECK (length(sub) BETWEEN 1 AND 255),
  ends_at INTEGER NOT NULL
) STRICT;
CREATE INDEX started_sign_ups_sub ON started_sign_ups (sub);
CREATE INDEX started_sign_ups_ends ON started_sign_ups (ends_at);
