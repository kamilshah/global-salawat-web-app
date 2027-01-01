-- Consent at sign-up (#165 part 2): which words a person agreed to, and when. One row for an account, replaced when they agree
-- to newer words. It goes with the account (src/deletion/steps.mjs).
CREATE TABLE consents (
  account_id TEXT NOT NULL PRIMARY KEY REFERENCES accounts (id),
  agreed_at INTEGER NOT NULL,
  words_version TEXT NOT NULL
) STRICT;
