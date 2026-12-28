-- How many different accounts took part (#121; #57 TD-07, TD-13). The public total may change only once enough of them did.
-- Only two numbers and two notes on each account: no list of who took part. All of it is internal and never leaves the server.

-- The period is the time since the last published value. A correction counts as taking part, as an ADD does.
CREATE TABLE period_cohort (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  period_id INTEGER NOT NULL CHECK (period_id >= 1),
  n INTEGER NOT NULL CHECK (n >= 0)
) STRICT;
-- Ever. Not lowered when an account is deleted.
CREATE TABLE total_cohort (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  n INTEGER NOT NULL CHECK (n >= 0)
) STRICT;

ALTER TABLE account_counters ADD COLUMN last_period_id INTEGER; -- the last period in which it took part
ALTER TABLE account_counters ADD COLUMN ever_contributed INTEGER NOT NULL DEFAULT 0 CHECK (ever_contributed IN (0, 1));

-- What was counted before belongs to the first period. The time of the last count tells who took part, also of an account
-- that is being deleted and whose rows have left. Nobody can have a correction without a count.
UPDATE account_counters SET last_period_id = 1, ever_contributed = 1 WHERE last_accepted_at IS NOT NULL;
INSERT INTO period_cohort (id, period_id, n) SELECT 1, 1, count(*) FROM account_counters WHERE ever_contributed = 1;
INSERT INTO total_cohort (id, n) SELECT 1, count(*) FROM account_counters WHERE ever_contributed = 1;

CREATE TRIGGER ledger_takes_part AFTER INSERT ON ledger BEGIN
  SELECT RAISE(ABORT, 'COUNTER_MISSING')
    WHERE NOT EXISTS (SELECT 1 FROM period_cohort) OR NOT EXISTS (SELECT 1 FROM total_cohort);
  UPDATE period_cohort SET n = n + 1
    WHERE (SELECT last_period_id FROM account_counters WHERE account_id = NEW.account_id) IS NOT period_id;
  UPDATE total_cohort SET n = n + 1
    WHERE (SELECT ever_contributed FROM account_counters WHERE account_id = NEW.account_id) = 0;
  UPDATE account_counters SET last_period_id = (SELECT period_id FROM period_cohort), ever_contributed = 1
    WHERE account_id = NEW.account_id;
END;
