import { Hono } from 'hono';
import { getAuth, isAllowed, type Env } from './auth.ts';

export const MAX_PER_SAVE = 100_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface User { id: string; email: string }
export type GetUser = (request: Request, env: Env) => Promise<User | null>;

const fromSession: GetUser = async (request, env) => (await getAuth(env).api.getSession({ headers: request.headers }))?.user ?? null;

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

  app.get('/api/totals', async (c) => {
    const { results } = await c.env.DB.prepare('SELECT scope, n FROM total WHERE scope IN (?1, ?2)')
      .bind('global', `u:${c.get('user').id}`).all<{ scope: string; n: number }>();
    const of = (scope: string) => results.find((r) => r.scope === scope)?.n ?? 0;
    return c.json({ mine: of(`u:${c.get('user').id}`), global: of('global') });
  });

  app.post('/api/count', async (c) => {
    if (c.req.header('origin') !== new URL(c.req.url).origin) return c.json({ error: 'Wrong origin' }, 403);
    const body = await c.req.json<{ id?: unknown; n?: unknown }>().catch(() => null);
    const id = body?.id;
    const n = body?.n;
    if (typeof id !== 'string' || !UUID.test(id) || typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_PER_SAVE) {
      return c.json({ error: 'Invalid count' }, 400);
    }
    const db = c.env.DB;
    const userId = c.get('user').id;
    // One transaction. Totals move only if this ID is new, so a retried save is not counted twice.
    const add = (scope: string) => db.prepare(
      'INSERT INTO total (scope, n) SELECT ?1, ?2 WHERE NOT EXISTS (SELECT 1 FROM entry WHERE id = ?3) ON CONFLICT (scope) DO UPDATE SET n = n + excluded.n',
    ).bind(scope, n, id);
    await db.batch([
      add('global'),
      add(`u:${userId}`),
      db.prepare('INSERT OR IGNORE INTO entry (id, user_id, n, day) VALUES (?1, ?2, ?3, ?4)').bind(id, userId, n, new Date().toISOString().slice(0, 10)),
    ]);
    return c.json({ ok: true });
  });

  return app;
}
