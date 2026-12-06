import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';

const consentPolicy = 'medical-local-v1';
const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };
const forbidden = { code: 'forbidden', message: 'Medical access denied.' };
const invalid = { code: 'invalid_request', message: 'Invalid request.' };
const update = z.strictObject({ information: z.string(), medicalConsent: z.literal(true) });
const utf8 = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const unhex = (value: string) => Uint8Array.from(value.match(/../g) ?? [], pair => Number.parseInt(pair, 16));
const sessions = `
  SELECT m.id AS id, 'Member' AS role, 'member' AS kind
  FROM member_sessions AS session JOIN members AS m ON m.id = session.member_id
  WHERE session.token_hash = ? AND session.expires_at > ?
  UNION ALL
  SELECT s.id, s.role, 'staff'
  FROM staff_sessions AS session JOIN staff AS s ON s.id = session.staff_id
  WHERE session.token_hash = ? AND session.expires_at > ? AND s.must_change_password = 0`;
const ownOrAdmin = `actor.role = 'Admin' OR (actor.kind = 'member' AND actor.id = member.id)`;
const assigned = `actor.role = 'Trainer' AND EXISTS (
    SELECT 1 FROM member_trainer_assignments
    WHERE member_id = member.id AND staff_id = actor.id
  )`;
const keyFrom = (secret?: string) => {
  if (!secret || !/^[0-9a-f]{64}$/i.test(secret)) throw new Error('Medical encryption key unavailable');
  return crypto.subtle.importKey('raw', unhex(secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
};
const aad = (id: string) => utf8.encode(`member-medical:${id}`);

export function registerMemberMedical(app: Hono<AppEnv>, clock: () => number) {
  const authenticate: MiddlewareHandler<AppEnv> = async (c, next) => {
    const origin = c.req.header('origin');
    if (c.req.method === 'PUT' && origin !== undefined && origin !== new URL(c.req.url).origin) {
      return c.json(forbidden, 403);
    }
    const cookies = (c.req.header('cookie') ?? '').split(';').map(x => x.trim()).filter(x => x.startsWith('session='));
    const token = cookies.length === 1 ? cookies[0].slice(8) : '';
    if (!/^[0-9a-f]{64}$/.test(token)) return c.json(unauthorized, 401);
    const hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(token))));
    const now = clock();
    const result = await c.env.DB.prepare(sessions).bind(hash, now, hash, now).all();
    if (result.results.length !== 1) return c.json(unauthorized, 401);
    c.set('medicalSessionHash', hash);
    await next();
  };

  app.get('/api/v1/members/:memberId/medical', authenticate, async c => {
    const id = c.req.param('memberId');
    const hash = c.get('medicalSessionHash');
    const now = clock();
    const state = await c.env.DB.prepare(`
      WITH actors AS (${sessions})
      SELECT medical.encrypted_information, medical.nonce
      FROM members AS member CROSS JOIN actors AS actor
      LEFT JOIN member_medical AS medical ON medical.member_id = member.id
      WHERE member.id = ? AND (SELECT count(*) FROM actors) = 1
        AND (${ownOrAdmin} OR (${assigned}))`).bind(hash, now, hash, now, id)
      .first<{ encrypted_information: string | null; nonce: string | null }>();
    if (!state) return c.json(forbidden, 403);
    if (state.encrypted_information === null || state.nonce === null) {
      return c.json({ information: null, medicalConsent: false }, 200);
    }
    const key = await keyFrom(c.env.MEDICAL_KEY_HEX);
    const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unhex(state.nonce), additionalData: aad(id) },
      key, unhex(state.encrypted_information));
    return c.json({ information: new TextDecoder().decode(text), medicalConsent: true }, 200);
  });

  app.put('/api/v1/members/:memberId/medical', authenticate, async c => {
    const id = c.req.param('memberId');
    const db = c.env.DB;
    const hash = c.get('medicalSessionHash');
    const initial = clock();
    const target = `SELECT actor.id, actor.kind FROM members AS member CROSS JOIN actors AS actor
      WHERE member.id = ? AND (SELECT count(*) FROM actors) = 1 AND (${ownOrAdmin})`;
    if (!await db.prepare(`WITH actors AS (${sessions}) ${target}`).bind(hash, initial, hash, initial, id).first()) {
      return c.json(forbidden, 403);
    }
    const parsed = update.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const key = await keyFrom(c.env.MEDICAL_KEY_HEX);
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad(id) },
      key, utf8.encode(parsed.data.information));
    const now = clock();
    const [saved] = await db.batch([
      db.prepare(`
        WITH actors AS (${sessions})
        INSERT INTO member_medical (member_id, encrypted_information, nonce, consent_policy, consent_at)
        SELECT ?, ?, ?, ?, ? WHERE EXISTS (${target})
        ON CONFLICT(member_id) DO UPDATE SET
          encrypted_information = excluded.encrypted_information, nonce = excluded.nonce,
          consent_policy = excluded.consent_policy, consent_at = excluded.consent_at`)
        .bind(hash, now, hash, now, id, hex(new Uint8Array(sealed)), hex(nonce), consentPolicy, now, id),
      db.prepare(`
        WITH actors AS (${sessions}), authorized AS (${target})
        INSERT INTO member_medical_audit (id, member_id, actor_id, actor_kind, changed_fields, created_at)
        SELECT ?, ?, id, kind, 'information,medicalConsent', ? FROM authorized WHERE changes() = 1`)
        .bind(hash, now, hash, now, id, crypto.randomUUID(), id, now)
    ]);
    return saved.meta.changes === 1 ? c.json(parsed.data, 200) : c.json(forbidden, 403);
  });
}
