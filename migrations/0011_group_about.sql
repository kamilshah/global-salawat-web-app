-- What a group is for, in its owners' words (#145, GR-7). Made-up words only, until the documents of #52 and #53 are settled.
ALTER TABLE groups ADD COLUMN about TEXT CHECK (length(about) BETWEEN 1 AND 500);

-- Gone from the first step of a deletion on, and nothing puts words back.
CREATE TRIGGER groups_close_about AFTER UPDATE OF state ON groups WHEN NEW.state = 'DELETING' BEGIN
  UPDATE groups SET about = NULL WHERE id = NEW.id;
END;
CREATE TRIGGER groups_about BEFORE UPDATE OF about ON groups WHEN OLD.state = 'DELETING' AND NEW.about IS NOT NULL BEGIN
  SELECT RAISE(ABORT, 'GROUP_NOT_ACTIVE');
END;
