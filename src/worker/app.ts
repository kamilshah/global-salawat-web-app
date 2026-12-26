import { Hono } from 'hono';
import { getAuth, isAllowed, type Env } from './auth.ts';

export const MAX_PER_SAVE = 100_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const today = () => new Date().toISOString().slice(0, 10);
/** The first day of the 31-day window (G-005). */
const windowStart = () => new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
const newCode = () => crypto.randomUUID().replaceAll('-', '');

export interface User { id: string; email: string }
export type GetUser = (request: Request, env: Env) => Promise<User | null>;

const fromSession: GetUser = async (request, env) => // No renewal here: this call cannot send the new cookie. The app renews through /api/auth/get-session.
  (await getAuth(env).api.getSession({ headers: request.headers, query: { disableRefresh: true } }))?.user ?? null;

export function createApp(getUser: GetUser = fromSession) {
  const app = new Hono<{ Bindings: Env; Variables: { user: User } }>();

  app.on(['GET', 'POST'], '/api/auth/*', (c) => getAuth(c.env).handler(c.req.raw));

  app.use('/api/*', async (c, next) => {
    const user = await getUser(c.req.raw, c.env);
    // Checked on every request, so removing someone from the list takes effect at once.
    if (!user || !isAllowed(user.email, c.env.ALLOWED_EMAILS)) return c.json({ error: 'Please sign in' }, 401);
    c.set('user', user);
    await next();
  });

  // Every change must come from this site.
  app.use('/api/*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.header('origin') !== new URL(c.req.url).origin) return c.json({ error: 'Wrong origin' }, 403);
    await next();
  });

  const roleIn = async (db: D1Database, groupId: string, userId: string) =>
    (await db.prepare('SELECT role FROM member WHERE group_id = ?1 AND user_id = ?2').bind(groupId, userId).first<{ role: string }>())?.role;
  const body = async (request: { json: () => Promise<unknown> }) =>
    ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  app.get('/api/totals', async (c) => {
    const db = c.env.DB;
    const userId = c.get('user').id;
    const own = await db.prepare('SELECT scope, n FROM total WHERE scope IN (?1, ?2)').bind('global', `u:${userId}`).all<{ scope: string; n: number }>();
    const of = (scope: string) => own.results.find((r) => r.scope === scope)?.n ?? 0;
    const groups = await db.prepare(
      `SELECT g.id, g.name, m.role, COALESCE(t.n, 0) AS total, CASE WHEN m.role = 'admin' THEN g.invite_code END AS invite
       FROM member m JOIN grp g ON g.id = m.group_id LEFT JOIN total t ON t.scope = 'g:' || g.id
       WHERE m.user_id = ?1 ORDER BY g.name`,
    ).bind(userId).all();
    return c.json({ mine: of(`u:${userId}`), global: of('global'), groups: groups.results });
  });

  app.post('/api/count', async (c) => {
    const { id, n, group = null } = await body(c.req);
    if (typeof id !== 'string' || !UUID.test(id) || typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_PER_SAVE) {
      return c.json({ error: 'Invalid count' }, 400);
    }
    const db = c.env.DB;
    const userId = c.get('user').id;
    if (group !== null && (typeof group !== 'string' || !(await roleIn(db, group, userId)))) return c.json({ error: 'Not a member' }, 404);
    // One transaction. Totals move only if this ID is new, so a retried save is not counted twice.
    const add = (scope: string) => db.prepare(
      'INSERT INTO total (scope, n) SELECT ?1, ?2 WHERE NOT EXISTS (SELECT 1 FROM entry WHERE id = ?3) ON CONFLICT (scope) DO UPDATE SET n = n + excluded.n',
    ).bind(scope, n, id);
    const scopes = ['global', `u:${userId}`, ...(group ? [`g:${group}`, `m:${group}:${userId}`] : [])];
    await db.batch([
      ...scopes.map(add),
      db.prepare('INSERT OR IGNORE INTO entry (id, user_id, n, day, group_id) VALUES (?1, ?2, ?3, ?4, ?5)').bind(id, userId, n, today(), group),
    ]);
    return c.json({ ok: true });
  });

  app.get('/api/entries', async (c) => {
    const { results } = await c.env.DB.prepare(
      `SELECT e.id, e.n, e.day, CASE WHEN e.group_id IS NOT NULL AND g.id IS NULL THEN 'deleted group' ELSE g.name END AS groupName FROM entry e LEFT JOIN grp g ON g.id = e.group_id
       WHERE e.user_id = ?1 AND e.deleted = 0 AND e.day >= ?2 ORDER BY e.rowid DESC LIMIT 50`,
    ).bind(c.get('user').id, windowStart()).all();
    return c.json(results);
  });

  // Removing a mistake: only your own entry, and only within the retention window (G-005).
  app.delete('/api/entries/:id', async (c) => {
    const db = c.env.DB;
    const mine = 'id = ?1 AND user_id = ?2 AND deleted = 0 AND day >= ?3';
    const bind = [c.req.param('id'), c.get('user').id, windowStart()];
    const results = await db.batch([
      db.prepare(
        `UPDATE total SET n = n - (SELECT n FROM entry WHERE ${mine}) WHERE scope IN (
           SELECT 'global' FROM entry WHERE ${mine}
           UNION ALL SELECT 'u:' || user_id FROM entry WHERE ${mine}
           UNION ALL SELECT 'g:' || group_id FROM entry WHERE ${mine}
           UNION ALL SELECT 'm:' || group_id || ':' || user_id FROM entry WHERE ${mine})`,
      ).bind(...bind),
      db.prepare(`UPDATE entry SET deleted = 1 WHERE ${mine}`).bind(...bind),
    ]);
    return results[1]!.meta.changes ? c.json({ ok: true }) : c.json({ error: 'Not found' }, 404);
  });

  app.post('/api/groups', async (c) => {
    const { name, consent } = await body(c.req);
    const clean = typeof name === 'string' ? name.trim() : '';
    if (!clean || clean.length > 60) return c.json({ error: 'Give the group a name of up to 60 characters' }, 400);
    if (consent !== true) return c.json({ error: 'Consent is needed' }, 400);
    const db = c.env.DB;
    const id = crypto.randomUUID();
    await db.batch([
      db.prepare('INSERT INTO grp (id, name, invite_code, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, clean, newCode(), today()),
      db.prepare("INSERT INTO member (group_id, user_id, role, consented_at) VALUES (?1, ?2, 'admin', ?3)").bind(id, c.get('user').id, new Date().toISOString()),
    ]);
    return c.json({ id });
  });

  const invited = (db: D1Database, code: string) => db.prepare('SELECT id, name FROM grp WHERE invite_code = ?1').bind(code).first<{ id: string; name: string }>();

  app.get('/api/invites/:code', async (c) => {
    const group = await invited(c.env.DB, c.req.param('code'));
    return group ? c.json({ name: group.name }) : c.json({ error: 'This invite link no longer works' }, 404);
  });

  app.post('/api/invites/:code', async (c) => {
    if ((await body(c.req)).consent !== true) return c.json({ error: 'Consent is needed' }, 400);
    const group = await invited(c.env.DB, c.req.param('code'));
    if (!group) return c.json({ error: 'This invite link no longer works' }, 404);
    await c.env.DB.prepare("INSERT OR IGNORE INTO member (group_id, user_id, role, consented_at) VALUES (?1, ?2, 'member', ?3)")
      .bind(group.id, c.get('user').id, new Date().toISOString()).run();
    return c.json({ id: group.id });
  });

  // G-013: admins see their own group's members and what each gave to that group, nothing else.
  // Anyone who is not an admin gets "not found".
  app.get('/api/groups/:id/members', async (c) => {
    const db = c.env.DB;
    const groupId = c.req.param('id');
    if ((await roleIn(db, groupId, c.get('user').id)) !== 'admin') return c.json({ error: 'Not found' }, 404);
    const { results } = await db.prepare(
      `SELECT m.user_id AS userId, u.name, m.role, COALESCE(t.n, 0) AS total,
         (SELECT MAX(day) FROM entry e WHERE e.group_id = m.group_id AND e.user_id = m.user_id AND e.deleted = 0) AS lastDay
       FROM member m JOIN user u ON u.id = m.user_id LEFT JOIN total t ON t.scope = 'm:' || m.group_id || ':' || m.user_id
       WHERE m.group_id = ?1 ORDER BY u.name`,
    ).bind(groupId).all();
    return c.json(results);
  });

  // Leave a group, or (admins) remove someone. What was already given stays in the group total.
  // The last person to leave deletes the group, so an old invite link cannot bring back a group with no admin.
  app.delete('/api/groups/:id/members/:userId', async (c) => {
    const db = c.env.DB;
    const groupId = c.req.param('id');
    const target = c.req.param('userId') === 'me' ? c.get('user').id : c.req.param('userId');
    const role = await roleIn(db, groupId, c.get('user').id);
    if (!role || (target !== c.get('user').id && role !== 'admin')) return c.json({ error: 'Not found' }, 404);
    // A group with other people in it must keep an admin.
    const empty = 'NOT EXISTS (SELECT 1 FROM member WHERE group_id = ?1)';
    // One transaction, so nobody can join between the leaving and the deleting.
    const [res] = await db.batch([
      db.prepare(
        `DELETE FROM member WHERE group_id = ?1 AND user_id = ?2 AND NOT (
           role = 'admin'
           AND (SELECT COUNT(*) FROM member WHERE group_id = ?1 AND role = 'admin') = 1
           AND (SELECT COUNT(*) FROM member WHERE group_id = ?1) > 1)`,
      ).bind(groupId, target),
      db.prepare(`DELETE FROM total WHERE scope = 'g:' || ?1 AND ${empty}`).bind(groupId),
      db.prepare(`DELETE FROM grp WHERE id = ?1 AND ${empty}`).bind(groupId),
    ]);
    return res!.meta.changes ? c.json({ ok: true }) : c.json({ error: 'A group needs an admin' }, 409);
  });

  // An admin can make another member an admin, who can then see members' counts (G-013).
  app.post('/api/groups/:id/members/:userId/admin', async (c) => {
    const db = c.env.DB;
    const groupId = c.req.param('id');
    if ((await roleIn(db, groupId, c.get('user').id)) !== 'admin') return c.json({ error: 'Not found' }, 404);
    const res = await db.prepare("UPDATE member SET role = 'admin' WHERE group_id = ?1 AND user_id = ?2").bind(groupId, c.req.param('userId')).run();
    return res.meta.changes ? c.json({ ok: true }) : c.json({ error: 'Not found' }, 404);
  });

  app.post('/api/groups/:id/invite', async (c) => {
    const groupId = c.req.param('id');
    if ((await roleIn(c.env.DB, groupId, c.get('user').id)) !== 'admin') return c.json({ error: 'Not found' }, 404);
    await c.env.DB.prepare('UPDATE grp SET invite_code = ?1 WHERE id = ?2').bind(newCode(), groupId).run();
    return c.json({ ok: true });
  });

  // Deletes the person and their records. Group and global totals keep their counts, with no name attached.
  app.delete('/api/account', async (c) => {
    if ((await body(c.req)).confirm !== true) return c.json({ error: 'Confirmation is needed' }, 400);
    const db = c.env.DB;
    const alone = 'SELECT group_id FROM member WHERE user_id = ?1 AND group_id NOT IN (SELECT group_id FROM member WHERE user_id <> ?1)';
    const run = (sql: string) => db.prepare(sql).bind(c.get('user').id);
    // One transaction, in this order: the later statements remove the rows the earlier ones read.
    await db.batch([
      run(`DELETE FROM total WHERE scope IN (SELECT 'g:' || group_id FROM (${alone}))`),
      run(`DELETE FROM grp WHERE id IN (${alone})`),
      // A group they alone run passes to its longest-standing other member.
      run(`UPDATE member SET role = 'admin' WHERE (group_id, user_id) IN (
             SELECT m.group_id, (SELECT x.user_id FROM member x WHERE x.group_id = m.group_id AND x.user_id <> ?1 ORDER BY x.consented_at, x.user_id LIMIT 1)
             FROM member m WHERE m.user_id = ?1 AND m.role = 'admin'
               AND NOT EXISTS (SELECT 1 FROM member a WHERE a.group_id = m.group_id AND a.role = 'admin' AND a.user_id <> ?1))`),
      run(`DELETE FROM total WHERE scope = 'u:' || ?1 OR (substr(scope, 1, 2) = 'm:' AND substr(scope, -length(?1) - 1) = ':' || ?1)`),
      run('DELETE FROM entry WHERE user_id = ?1'),
      run('DELETE FROM member WHERE user_id = ?1'),
      run('DELETE FROM session WHERE userId = ?1'),
      run('DELETE FROM account WHERE userId = ?1'),
      run('DELETE FROM user WHERE id = ?1'),
    ]);
    return c.json({ ok: true });
  });

  return app;
}
