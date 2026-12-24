-- Groups (G-006, G-007, G-013). "deleted" keeps a removed entry's ID, so a late retry cannot add it back.
create table "grp" ("id" text primary key, "name" text not null, "invite_code" text not null unique, "created_at" text not null);
create table "member" ("group_id" text not null references "grp" ("id") on delete cascade, "user_id" text not null references "user" ("id") on delete cascade, "role" text not null check ("role" in ('admin', 'member')), "consented_at" text not null, primary key ("group_id", "user_id"));
create index "member_user" on "member" ("user_id");
alter table "entry" add column "group_id" text;
alter table "entry" add column "deleted" integer not null default 0;
create index "entry_group_user" on "entry" ("group_id", "user_id", "day");
