-- Public groups (#151): anybody signed in finds and joins them. Made-up people only, until the documents of #52 and #53 are settled.
ALTER TABLE groups ADD COLUMN visibility TEXT NOT NULL DEFAULT 'PRIVATE' CHECK (visibility IN ('PRIVATE', 'PUBLIC'));

-- Who joined a private group was told that its members see each other; nothing may make that untrue.
CREATE TRIGGER groups_kind BEFORE UPDATE OF visibility ON groups BEGIN
  SELECT RAISE(ABORT, 'GROUP_KIND_FIXED');
END;
-- People join a public group from the list only.
CREATE TRIGGER group_invitations_private BEFORE INSERT ON group_invitations
WHEN EXISTS (SELECT 1 FROM groups WHERE id = NEW.group_id AND visibility = 'PUBLIC') BEGIN
  SELECT RAISE(ABORT, 'GROUP_PUBLIC');
END;
CREATE TRIGGER group_invitations_stay_private BEFORE UPDATE OF group_id ON group_invitations
WHEN EXISTS (SELECT 1 FROM groups WHERE id = NEW.group_id AND visibility = 'PUBLIC') BEGIN
  SELECT RAISE(ABORT, 'GROUP_PUBLIC');
END;
CREATE TRIGGER group_members_public BEFORE INSERT ON group_members
WHEN NEW.role <> 'OWNER' AND NEW.may_invite = 1 AND EXISTS (SELECT 1 FROM groups WHERE id = NEW.group_id AND visibility = 'PUBLIC') BEGIN
  SELECT RAISE(ABORT, 'GROUP_PUBLIC');
END;
CREATE TRIGGER group_members_stay_public BEFORE UPDATE OF role, may_invite ON group_members
WHEN NEW.role <> 'OWNER' AND NEW.may_invite = 1 AND EXISTS (SELECT 1 FROM groups WHERE id = NEW.group_id AND visibility = 'PUBLIC') BEGIN
  SELECT RAISE(ABORT, 'GROUP_PUBLIC');
END;
