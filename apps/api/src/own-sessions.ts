import type { Hono, MiddlewareHandler } from 'hono';
import type { AppEnv } from './index.js';
import { accountMismatch, matchesExpectedAccount, type AccountKind } from './expected-account.js';

type SessionEnv = AppEnv & { Variables: { ownSession: { kind: AccountKind; id: string; hash: string } } };
const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };
const gated = { code: 'password_change_required', message: 'Password change required.' };
const notFound = { code: 'session_not_found', message: 'Session not found.' };

// Table and column names come only from the two internal account kinds.
function presentedSession(kind: AccountKind) {
  const accounts = kind === 'staff' ? 'staff' : 'members';
  const gate = kind === 'staff' ? 'account.must_change_password' : '0';
  return `SELECT '${kind}' AS kind, account.id, ${gate} AS gated
    FROM ${kind}_sessions AS presented JOIN ${accounts} AS account ON account.id = presented.${kind}_id
    WHERE presented.token_hash = ?1 AND presented.expires_at > ?2
      AND account.password_hash IS NOT NULL AND account.password_salt IS NOT NULL`;
}

const matchingAccounts = `${presentedSession('staff')} UNION ALL ${presentedSession('member')}`;
const authorizedOwner = (kind: AccountKind) =>
  `SELECT id FROM (${presentedSession(kind)}) WHERE gated = 0 AND id = ?3`;

export function registerOwnSessions(app: Hono<AppEnv>, clock: () => number, digest: (value: string) => Promise<string>) {
  const authenticate: MiddlewareHandler<SessionEnv> = async (c, next) => {
    const origin = c.req.header('origin');
    if (c.req.method === 'DELETE' && origin !== undefined && origin !== new URL(c.req.url).origin) {
      return c.json({ code: 'cross_origin', message: 'Cross-origin request denied.' }, 403);
    }
    const cookies = (c.req.header('cookie') ?? '').split(';').map(part => part.trim()).filter(part => part.startsWith('session='));
    const token = cookies.length === 1 ? cookies[0].slice('session='.length) : '';
    if (!/^[0-9a-f]{64}$/.test(token)) return c.json(unauthorized, 401);
    const hash = await digest(token);
    const { results } = await c.env.DB.prepare(matchingAccounts).bind(hash, clock()).all<{ kind: AccountKind; id: string; gated: number }>();
    if (results.length !== 1) return c.json(unauthorized, 401);
    const { kind, id, gated: needsPasswordChange } = results[0];
    if (!matchesExpectedAccount(c.req.header('X-Expected-Account'), kind, id)) return c.json(accountMismatch, 409);
    if (needsPasswordChange) return c.json(gated, 403);
    c.set('ownSession', { kind, id, hash });
    await next();
  };

  app.get('/api/v1/me/sessions', authenticate, async c => {
    const { kind, id, hash } = c.get('ownSession');
    const { results } = await c.env.DB.prepare(`
      SELECT public_id AS id, started_at AS startedAt, token_hash = ?1 AS current
      FROM ${kind}_sessions
      WHERE ${kind}_id = (${authorizedOwner(kind)}) AND expires_at > ?2
      ORDER BY current DESC, started_at DESC, public_id`)
      .bind(hash, clock(), id).all<{ id: string; startedAt: number | null; current: number }>();
    if (!results.length) return c.json(unauthorized, 401);
    return c.json({ sessions: results.map(({ id, startedAt, current }) => ({
      id, startedAt: startedAt === null ? null : new Date(startedAt).toISOString(), current: Boolean(current)
    })) });
  });

  app.delete('/api/v1/me/sessions/:sessionId', authenticate, async c => {
    const id = c.req.param('sessionId');
    if (!/^[0-9a-f]{32}$/.test(id)) return c.json(notFound, 404);
    const { kind, id: ownerId, hash } = c.get('ownSession');
    const now = clock();
    const db = c.env.DB;
    // Resolve the owner inside the delete so a concurrent invalidation cannot authorize a write.
    const [owner, revoked] = await db.batch([
      db.prepare(authorizedOwner(kind)).bind(hash, now, ownerId),
      db.prepare(`DELETE FROM ${kind}_sessions
        WHERE ${kind}_id = (${authorizedOwner(kind)}) AND public_id = ?4
          AND token_hash <> ?1 AND expires_at > ?2`).bind(hash, now, ownerId, id)
    ]);
    if (!owner.results.length) return c.json(unauthorized, 401);
    if (revoked.meta.changes !== 1) return c.json(notFound, 404);
    return c.body(null, 204);
  });
}
