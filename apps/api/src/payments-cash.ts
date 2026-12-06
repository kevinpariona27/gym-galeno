import type { Context, Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';

const invalid = { code: 'invalid_request', message: 'Invalid request.' };
const denied = { code: 'forbidden', message: 'Financial operation denied.' };
const needsPassword = { code: 'password_change_required', message: 'Password change required.' };
const missing = { code: 'not_found', message: 'Financial target not found.' };
const conflict = { code: 'financial_conflict', message: 'Financial operation conflicts with current state.' };
const maxMoney = Number.MAX_SAFE_INTEGER;
const money = z.number().int().min(0).max(maxMoney);
const reason = z.string().max(500).trim().min(1);
const justification = z.strictObject({ justification: reason });
const countInput = z.union([z.strictObject({ countedCentimos: money, justification: reason.optional() }), justification]);
const paymentId = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const paymentFields = { paymentId, amountCentimos: money.min(1) };
const paymentInput = z.union([
  z.strictObject({ ...paymentFields, method: z.literal('cash') }),
  z.strictObject({
    ...paymentFields, method: z.enum(['yape', 'plin']), fundsVerified: z.literal(true),
    reference: z.string().min(1).max(100).regex(/^\S(?:.*\S)?$/)
  })
]);
const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
});

// All writing statements authorize within the same database transaction as the mutation.
const staffGuard = `SELECT 1 FROM staff_sessions AS session JOIN staff AS actor ON actor.id = session.staff_id
  WHERE session.token_hash = ?1 AND actor.id = ?2 AND session.expires_at > ?3 AND actor.password_hash = ?4
    AND actor.must_change_password = 0 AND (actor.role = 'Admin' OR (?5 = 0 AND actor.role = 'Reception'))`;

function financialGate(adminOnly = false): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(needsPassword, 403);
    if (actor.role !== 'Admin' && (adminOnly || actor.role !== 'Reception')) return c.json(denied, 403);
    await next();
  };
}

function scope(c: Context<AppEnv>, now: number, adminOnly = false) {
  const actor = c.get('actor');
  return [actor.sessionHash, actor.id, now, actor.password_hash, adminOnly ? 1 : 0] as const;
}

async function rejected(c: Context<AppEnv>, checked: ReturnType<typeof scope>, exists?: D1PreparedStatement) {
  if (!await c.env.DB.prepare(staffGuard).bind(...checked).first()) return c.json(denied, 403);
  if (exists && !await exists.first()) return c.json(missing, 404);
  return c.json(conflict, 409);
}

type Drawer = {
  local_date: string; opened_by: string; counted_by: string; counted_centimos: number;
  closed_by: string | null; expected_centimos: number; difference_centimos: number;
  yape_centimos: number; plin_centimos: number;
};

function counted(c: Context<AppEnv>, drawer: Drawer) {
  if (drawer.closed_by === null) return c.json({ status: 'justification_required' }, 202);
  return c.json({
    date: drawer.local_date, openedBy: drawer.opened_by, countedBy: drawer.counted_by, closedBy: drawer.closed_by,
    countedCentimos: drawer.counted_centimos, expectedCentimos: drawer.expected_centimos,
    differenceCentimos: drawer.difference_centimos, yapeCentimos: drawer.yape_centimos, plinCentimos: drawer.plin_centimos
  }, 200);
}

export function registerPaymentsCash(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  app.post('/api/v1/cash-sessions', authenticate, financialGate(), async c => {
    const input = z.strictObject({ openingFloatCentimos: money }).safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json(invalid, 400);
    const db = c.env.DB;
    const now = clock();
    const date = calendar.format(now);
    const checked = scope(c, now);
    const openingId = crypto.randomUUID();
    const [opened] = await db.batch([
      db.prepare(`WITH pending AS (
        SELECT coalesce(sum(amount_centimos) FILTER (WHERE method = 'cash'), 0) AS cash,
          coalesce(sum(amount_centimos) FILTER (WHERE method = 'yape'), 0) AS yape,
          coalesce(sum(amount_centimos) FILTER (WHERE method = 'plin'), 0) AS plin
        FROM payment_reversals JOIN membership_payments ON membership_payments.id = payment_reversals.payment_id
        WHERE adjustment_session_date IS NULL AND session_date < ?6
      ) INSERT INTO cash_sessions (local_date, opening_id, opened_by, opened_at, opening_float_centimos,
        expected_centimos, yape_centimos, plin_centimos)
      SELECT ?6, ?7, ?2, ?3, ?8, ?8 - cash, -yape, -plin FROM pending
      WHERE EXISTS (${staffGuard}) AND ?8 - cash >= -${maxMoney}
        AND yape <= ${maxMoney} AND plin <= ${maxMoney}
      ON CONFLICT DO NOTHING`).bind(...checked, date, openingId, input.data.openingFloatCentimos),
      db.prepare(`UPDATE payment_reversals SET adjustment_session_date = ?
        WHERE adjustment_session_date IS NULL AND EXISTS (SELECT 1 FROM cash_sessions WHERE opening_id = ?)
          AND payment_id IN (SELECT id FROM membership_payments WHERE session_date < ?)`)
        .bind(date, openingId, date)
    ]);
    if (!opened.meta.changes) return rejected(c, checked);
    return c.json({ date, openedBy: checked[1] }, 201);
  });

  app.post('/api/v1/cash-sessions/:date/close', authenticate, financialGate(), async c => {
    const date = z.iso.date().safeParse(c.req.param('date'));
    const input = countInput.safeParse(await c.req.json().catch(() => null));
    if (!date.success || !input.success) return c.json(invalid, 400);
    const db = c.env.DB;
    const checked = scope(c, clock());
    const note = input.data.justification ?? null;
    const drawer = 'countedCentimos' in input.data
      ? await db.prepare(`UPDATE cash_sessions SET counted_centimos = ?7, counted_by = ?2, counted_at = ?3,
          closed_by = CASE WHEN abs(?7 - expected_centimos) <= 1000 OR ?8 IS NOT NULL THEN ?2 END,
          closed_at = CASE WHEN abs(?7 - expected_centimos) <= 1000 OR ?8 IS NOT NULL THEN ?3 END,
          difference_centimos = CASE WHEN abs(?7 - expected_centimos) <= 1000 OR ?8 IS NOT NULL
            THEN ?7 - expected_centimos END, justification = ?8
        WHERE local_date = ?6 AND counted_centimos IS NULL AND closed_at IS NULL
          AND ?7 - expected_centimos <= ${maxMoney} AND EXISTS (${staffGuard}) RETURNING *`)
        .bind(...checked, date.data, input.data.countedCentimos, note).first<Drawer>()
      : await db.prepare(`UPDATE cash_sessions SET closed_by = ?2, closed_at = ?3, justification = ?7,
          difference_centimos = counted_centimos - expected_centimos
        WHERE local_date = ?6 AND counted_centimos IS NOT NULL AND closed_at IS NULL
          AND EXISTS (${staffGuard}) RETURNING *`).bind(...checked, date.data, note).first<Drawer>();
    if (!drawer) {
      return rejected(c, checked, db.prepare('SELECT 1 FROM cash_sessions WHERE local_date = ?').bind(date.data));
    }
    return counted(c, drawer);
  });

  app.post('/api/v1/memberships/:membershipId/payments', authenticate, financialGate(), async c => {
    const input = paymentInput.safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json(invalid, 400);
    const { paymentId, method, amountCentimos } = input.data;
    const reference = 'reference' in input.data ? input.data.reference : null;
    const membershipId = c.req.param('membershipId');
    const db = c.env.DB;
    const now = clock();
    const checked = scope(c, now);
    const date = calendar.format(now);
    const command = crypto.randomUUID();
    const [recorded] = await db.batch([
      db.prepare(`INSERT INTO membership_payments (id, command_id, membership_id, session_date, method,
        amount_centimos, reference, staff_id, recorded_at)
        SELECT ?6, ?7, membership.id, drawer.local_date, ?10, ?11, ?12, ?2, ?3
        FROM memberships AS membership JOIN cash_sessions AS drawer ON drawer.local_date = ?9
        WHERE membership.id = ?8 AND membership.cancelled_at IS NULL
          AND ?11 <= membership.total_centimos - membership.paid_centimos - membership.voided_centimos
          AND drawer.counted_centimos IS NULL AND drawer.closed_at IS NULL AND EXISTS (${staffGuard})
          AND CASE ?10 WHEN 'cash' THEN drawer.expected_centimos WHEN 'yape' THEN drawer.yape_centimos
            ELSE drawer.plin_centimos END + ?11 <= ${maxMoney}
        ON CONFLICT DO NOTHING`)
        .bind(...checked, paymentId, command, membershipId, date, method, amountCentimos, reference),
      db.prepare(`UPDATE memberships SET paid_centimos = paid_centimos + ?
        WHERE id = ? AND EXISTS (SELECT 1 FROM membership_payments WHERE command_id = ?)`)
        .bind(amountCentimos, membershipId, command),
      db.prepare(`UPDATE cash_sessions SET expected_centimos = expected_centimos + ?,
          yape_centimos = yape_centimos + ?, plin_centimos = plin_centimos + ?
        WHERE local_date = ? AND EXISTS (SELECT 1 FROM membership_payments WHERE command_id = ?)`)
        .bind(method === 'cash' ? amountCentimos : 0, method === 'yape' ? amountCentimos : 0,
          method === 'plin' ? amountCentimos : 0, date, command)
    ]);
    if (!recorded.meta.changes) {
      return rejected(c, checked, db.prepare('SELECT 1 FROM memberships WHERE id = ?').bind(membershipId));
    }
    return c.json({ paymentId }, 201);
  });

  app.post('/api/v1/payments/:paymentId/reversal', authenticate, financialGate(true), async c => {
    const id = paymentId.safeParse(c.req.param('paymentId'));
    const input = justification.safeParse(await c.req.json().catch(() => null));
    if (!id.success || !input.success) return c.json(invalid, 400);
    const db = c.env.DB;
    const checked = scope(c, clock(), true);
    const command = crypto.randomUUID();
    const [reversed] = await db.batch([
      db.prepare(`INSERT INTO payment_reversals
        (payment_id, command_id, staff_id, reversed_at, reason, adjustment_session_date)
        SELECT payment.id, ?7, ?2, ?3, ?8, target.local_date
        FROM membership_payments AS payment JOIN memberships AS membership ON membership.id = payment.membership_id
        JOIN cash_sessions AS original ON original.local_date = payment.session_date
        LEFT JOIN cash_sessions AS target ON target.closed_at IS NULL AND target.counted_centimos IS NULL
          AND target.local_date >= original.local_date
        WHERE payment.id = ?6 AND membership.paid_centimos >= payment.amount_centimos
          AND (original.closed_at IS NOT NULL OR original.counted_centimos IS NULL) AND EXISTS (${staffGuard})
          AND (target.local_date IS NULL OR CASE payment.method WHEN 'cash' THEN target.expected_centimos
            WHEN 'yape' THEN target.yape_centimos ELSE target.plin_centimos END
            - payment.amount_centimos >= -${maxMoney})
        ON CONFLICT DO NOTHING`).bind(...checked, id.data, command, input.data.justification),
      db.prepare(`UPDATE memberships AS membership SET
          paid_centimos = membership.paid_centimos - payment.amount_centimos,
          voided_centimos = membership.voided_centimos + CASE WHEN membership.cancelled_at IS NULL
            THEN 0 ELSE payment.amount_centimos END
        FROM membership_payments AS payment JOIN payment_reversals AS reversal ON reversal.payment_id = payment.id
        WHERE reversal.command_id = ? AND membership.id = payment.membership_id`).bind(command),
      db.prepare(`UPDATE cash_sessions AS drawer SET
          expected_centimos = drawer.expected_centimos
            - CASE WHEN payment.method = 'cash' THEN payment.amount_centimos ELSE 0 END,
          yape_centimos = drawer.yape_centimos
            - CASE WHEN payment.method = 'yape' THEN payment.amount_centimos ELSE 0 END,
          plin_centimos = drawer.plin_centimos
            - CASE WHEN payment.method = 'plin' THEN payment.amount_centimos ELSE 0 END
        FROM membership_payments AS payment JOIN payment_reversals AS reversal ON reversal.payment_id = payment.id
        WHERE reversal.command_id = ? AND drawer.local_date = reversal.adjustment_session_date`).bind(command)
    ]);
    if (!reversed.meta.changes) {
      return rejected(c, checked, db.prepare('SELECT 1 FROM membership_payments WHERE id = ?').bind(id.data));
    }
    return c.body(null, 204);
  });
}
