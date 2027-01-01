-- "Report a problem" (#165 part 5): what a member says about their group, somebody in it or a safety concern, until it is dealt with.
-- It keeps copies of the words and names as they were, so that changing them hides nothing. Nothing of it is told to owners or members.
CREATE TABLE reports (
  id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 32),
  day TEXT NOT NULL CHECK (day IS date(day)),
  subject TEXT NOT NULL CHECK (subject IN ('GROUP', 'MEMBER', 'SAFETY')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 20),
  -- Each of these is emptied once what it is about is deleted.
  reporter_id TEXT REFERENCES accounts (id),
  group_id TEXT REFERENCES groups (id),
  reported_id TEXT REFERENCES accounts (id) CHECK (reported_id IS NULL OR subject = 'MEMBER'),
  words TEXT CHECK (length(words) BETWEEN 1 AND 500),
  group_name TEXT,
  group_about TEXT,
  reported_name TEXT
) STRICT;
CREATE INDEX reports_reporter ON reports (reporter_id, day);
CREATE INDEX reports_reported ON reports (reported_id);
CREATE INDEX reports_group ON reports (group_id);

-- It can only lose something, never say something else.
CREATE TRIGGER reports_fixed BEFORE UPDATE ON reports
WHEN NEW.id IS NOT OLD.id OR NEW.day IS NOT OLD.day OR NEW.subject IS NOT OLD.subject OR NEW.reason IS NOT OLD.reason
  OR (NEW.reporter_id IS NOT NULL AND NEW.reporter_id IS NOT OLD.reporter_id)
  OR (NEW.group_id IS NOT NULL AND NEW.group_id IS NOT OLD.group_id)
  OR (NEW.reported_id IS NOT NULL AND NEW.reported_id IS NOT OLD.reported_id)
  OR (NEW.words IS NOT NULL AND NEW.words IS NOT OLD.words)
  OR (NEW.group_name IS NOT NULL AND NEW.group_name IS NOT OLD.group_name)
  OR (NEW.group_about IS NOT NULL AND NEW.group_about IS NOT OLD.group_about)
  OR (NEW.reported_name IS NOT NULL AND NEW.reported_name IS NOT OLD.reported_name) BEGIN
  SELECT RAISE(ABORT, 'REPORT_FIXED');
END;

-- With the first step of a deletion, so also when it is done again after a restore. The reason and the day stay.
CREATE TRIGGER accounts_reports_go AFTER UPDATE OF state ON accounts WHEN NEW.state = 'DELETING' BEGIN
  UPDATE reports SET reporter_id = NULL, words = NULL WHERE reporter_id = NEW.id;
  UPDATE reports SET reported_id = NULL, reported_name = NULL, words = NULL WHERE reported_id = NEW.id;
END;
CREATE TRIGGER groups_reports_go AFTER UPDATE OF state ON groups WHEN NEW.state = 'DELETING' BEGIN
  UPDATE reports SET group_id = NULL, group_name = NULL, group_about = NULL, reported_name = NULL, words = NULL WHERE group_id = NEW.id;
END;
