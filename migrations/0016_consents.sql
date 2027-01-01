-- Consent (#165 part 2): which words a person agreed to, when, and when they took it back. One row for each agreement, kept as it
-- was, so that it can be shown what was agreed to and when. They all go with the account (src/deletion/steps.mjs).
CREATE TABLE consents (
  account_id TEXT NOT NULL REFERENCES accounts (id),
  agreed_at INTEGER NOT NULL,
  words_version TEXT NOT NULL,
  withdrawn_at INTEGER CHECK (withdrawn_at >= agreed_at)  -- nothing sets it yet: the button to take it back comes in its own change
) STRICT;
-- Agreeing again to what still stands adds nothing.
CREATE UNIQUE INDEX consents_standing ON consents (account_id, words_version) WHERE withdrawn_at IS NULL;
CREATE INDEX consents_account ON consents (account_id);

CREATE TRIGGER consents_fixed BEFORE UPDATE ON consents
WHEN OLD.withdrawn_at IS NOT NULL OR NEW.account_id <> OLD.account_id OR NEW.agreed_at <> OLD.agreed_at OR NEW.words_version <> OLD.words_version BEGIN
  SELECT RAISE(ABORT, 'CONSENT_FIXED');
END;
-- Who has taken it back: also for a request that was let in just before. Which words are asked now, only the server knows.
CREATE TRIGGER ledger_consent_stands BEFORE INSERT ON ledger
WHEN NEW.kind = 'ADD' AND EXISTS (SELECT 1 FROM consents WHERE account_id = NEW.account_id)
  AND NOT EXISTS (SELECT 1 FROM consents WHERE account_id = NEW.account_id AND withdrawn_at IS NULL) BEGIN
  SELECT RAISE(ABORT, 'CONSENT_MISSING');
END;
CREATE TRIGGER group_members_consent_stands BEFORE INSERT ON group_members
WHEN EXISTS (SELECT 1 FROM consents WHERE account_id = NEW.account_id)
  AND NOT EXISTS (SELECT 1 FROM consents WHERE account_id = NEW.account_id AND withdrawn_at IS NULL) BEGIN
  SELECT RAISE(ABORT, 'CONSENT_MISSING');
END;
