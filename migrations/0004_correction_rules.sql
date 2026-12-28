-- What a CORRECTION row must obey (#96, ADR-002 TD-06). Explicit refusals, as in 0002. An ADD is not affected.
-- The checks run in the inserting statement, so two corrections at once cannot take away more than there is.

CREATE INDEX ledger_corrected ON ledger (corrected_submission_id) WHERE corrected_submission_id IS NOT NULL;

CREATE TRIGGER ledger_correction BEFORE INSERT ON ledger WHEN NEW.kind = 'CORRECTION' BEGIN
  -- Stricter than a live key: a repeat never takes the units off twice, however late it arrives (#96 C-1).
  SELECT RAISE(ABORT, 'CORRECTION_REPEATED')
    WHERE EXISTS (SELECT 1 FROM ledger WHERE account_id = NEW.account_id AND op_id = NEW.op_id AND kind = 'CORRECTION');
  SELECT RAISE(ABORT, 'CORRECTION_ORIGINAL')
    WHERE NOT EXISTS (
      SELECT 1 FROM ledger
      WHERE id = NEW.corrected_submission_id AND kind = 'ADD' AND account_id = NEW.account_id
        AND attributed_local_date = NEW.attributed_local_date AND late_attribution = NEW.late_attribution
        AND occurred_local_date = NEW.occurred_local_date AND effective_at = NEW.effective_at
        AND source = NEW.source AND group_id IS NEW.group_id
    );
  SELECT RAISE(ABORT, 'CORRECTION_TOO_LARGE')
    WHERE (SELECT sum(units) FROM ledger WHERE id = NEW.corrected_submission_id OR corrected_submission_id = NEW.corrected_submission_id) + NEW.units < 0;
END;
