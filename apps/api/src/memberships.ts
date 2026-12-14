import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';

const durations = [
  { code: 'daily', base: 'daily', calendarDays: 1, calendarMonths: 0, fixed: 0, weeklyEntryDays: null },
  { code: 'traveler', base: 'traveler', calendarDays: 0, calendarMonths: 1, fixed: 0, weeklyEntryDays: 3 },
  { code: 'monthly', base: 'monthly', calendarDays: 0, calendarMonths: 1, fixed: 0, weeklyEntryDays: null },
  { code: 'quarterly', base: 'monthly', calendarDays: 0, calendarMonths: 3, fixed: 10, weeklyEntryDays: null },
  { code: 'annual', base: 'monthly', calendarDays: 0, calendarMonths: 12, fixed: 20, weeklyEntryDays: null }
] as const;

type Duration = typeof durations[number];
type BasePlan = Duration['base'];
type Price = { code: BasePlan; base_price_centimos: number };
const basePlan = z.enum(['daily', 'traveler', 'monthly']);
const priceChange = z.strictObject({ basePriceCentimos: z.number().int().min(1).max(750599937895082) });
export const invalid = { code: 'invalid_request', message: 'Invalid request.' };
const unauthorized = { code: 'unauthorized', message: 'Authentication required.' };
const reason = z.string().trim().min(1);
const changeDeadline = z.strictObject({ paymentDeadline: z.iso.date(), reason });
const cancel = z.strictObject({ reason });
export const forbidden = { code: 'forbidden', message: 'Membership operation denied.' };
export const notFound = { code: 'not_found', message: 'Membership target not found.' };
export const conflict = { code: 'conflict', message: 'Membership state changed or periods overlap.' };
const promotionUnavailable = { code: 'promotion_unavailable', message: 'Promotion cannot be used for this sale.' };
const newSalesOnly = { code: 'promotion_new_sales_only', message: 'Promotions are for members without a current or scheduled membership.' };
export const planCode = z.enum(['daily', 'traveler', 'monthly', 'quarterly', 'annual']);
const sale = z.strictObject({
  plan: planCode,
  startDate: z.iso.date().optional(),
  paymentDeadline: z.iso.date(),
  manualDiscount: z.strictObject({ percent: z.number().int().min(1).max(15), reason: z.string().trim().min(1) }).optional(),
  promotionId: z.string().min(1).optional()
}).refine(input => !input.manualDiscount || !input.promotionId);
export const limaCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
});
const lastEnd = `SELECT max(end_date_exclusive) FROM memberships
  WHERE member_id = ? AND cancelled_at IS NULL AND end_date_exclusive > ?`;
const unfinished = `SELECT 1 FROM memberships
  WHERE member_id = ? AND cancelled_at IS NULL AND end_date_exclusive > ?`;
const salesGuard = `
  SELECT 1 FROM staff_sessions AS session JOIN staff AS issuer ON issuer.id = session.staff_id
  WHERE session.token_hash = ? AND issuer.id = ? AND session.expires_at > ? AND issuer.password_hash = ?
    AND issuer.must_change_password = 0
    AND (issuer.role = 'Admin' OR (? = 0 AND issuer.role = 'Reception'))`;
export const needsPassword = { code: 'password_change_required', message: 'Password change required.' };
export const adminGuard = `
  SELECT 1 FROM staff_sessions AS session JOIN staff AS issuer ON issuer.id = session.staff_id
  WHERE session.token_hash = ? AND issuer.id = ? AND session.expires_at > ?
    AND issuer.password_hash = ? AND issuer.role = 'Admin' AND issuer.must_change_password = 0`;

// Multiply as integers before rounding; intermediate products need not fit a JS Number.
const discounted = (list: number, percent: number) => Number((BigInt(list) * BigInt(100 - percent) + 50n) / 100n);

function asPlan(duration: Duration, basePrice: number) {
  const list = basePrice * (duration.base === 'monthly' ? duration.calendarMonths : 1);
  return {
    code: duration.code, currency: 'PEN' as const,
    calendarDays: duration.calendarDays, calendarMonths: duration.calendarMonths, weeklyEntryDays: duration.weeklyEntryDays,
    listPriceCentimos: list, fixedDiscountPercent: duration.fixed, priceCentimos: discounted(list, duration.fixed)
  };
}

export async function currentPlan(db: D1Database, code: Duration['code']) {
  const duration = durations.find(plan => plan.code === code)!;
  const basePrice = await db.prepare('SELECT base_price_centimos FROM membership_catalog_prices WHERE code = ?')
    .bind(duration.base).first<number>('base_price_centimos');
  if (basePrice === null) throw new Error('Membership catalog seed missing');
  return { ...asPlan(duration, basePrice), base: duration.base, basePrice };
}

// The plan's price is checked too: a catalog cut can leave an old promotion more expensive than the plan.
const usablePromotion = `SELECT name, price_centimos FROM promotions
  WHERE id = ? AND plan = ? AND ended_at IS NULL AND start_date <= ? AND end_date >= ? AND price_centimos < ?`;
const promotionName = (membershipId: string) => `(SELECT promotion.name FROM membership_promotions AS used
  JOIN promotions AS promotion ON promotion.id = used.promotion_id
  WHERE used.membership_id = ${membershipId}) AS promotion_name`;

function endOfPeriod(start: string, duration: Duration) {
  const date = new Date(`${start}T00:00:00Z`);
  if (duration.calendarDays) date.setUTCDate(date.getUTCDate() + duration.calendarDays);
  else {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + duration.calendarMonths + 1, 0);
    date.setUTCDate(Math.min(day, date.getUTCDate()));
  }
  return date.toISOString().slice(0, 10);
}

type MembershipRow = {
  id: string; member_id: string; plan: Duration['code']; start_date: string; end_date_exclusive: string;
  payment_deadline: string; list_price_centimos: number; fixed_discount_percent: number;
  applied_discount_percent: number; total_centimos: number; paid_centimos: number; voided_centimos: number;
  cancelled_at: number | null; cancelled_by: string | null; cancellation_reason: string | null;
  promotion_name: string | null;
};
function membership(row: MembershipRow, today: string) {
  const balance = row.total_centimos - row.paid_centimos - row.voided_centimos;
  return {
    id: row.id, memberId: row.member_id, plan: row.plan, currency: 'PEN' as const,
    startDate: row.start_date, endDateExclusive: row.end_date_exclusive,
    status: row.cancelled_at !== null ? 'cancelled' : today < row.start_date ? 'scheduled'
      : today >= row.end_date_exclusive ? 'expired' : 'active',
    listPriceCentimos: row.list_price_centimos, fixedDiscountPercent: row.fixed_discount_percent,
    appliedDiscountPercent: row.applied_discount_percent, totalCentimos: row.total_centimos,
    paidCentimos: row.paid_centimos, balanceCentimos: balance, voidedCentimos: row.voided_centimos,
    paymentDeadline: row.payment_deadline, overdue: balance > 0 && today > row.payment_deadline,
    ...(row.promotion_name === null ? {} : { promotionName: row.promotion_name })
  };
}

const readPrices = 'SELECT code, base_price_centimos FROM membership_catalog_prices';
const ownBalanceTarget = `SELECT member_id AS id FROM member_sessions
  WHERE token_hash = ? AND expires_at > ?`;
const staffBalanceTarget = `SELECT id FROM members WHERE id = ? AND EXISTS (${salesGuard})`;
async function readBalance(
  db: D1Database, target: 'member' | 'staff', bindings: (string | number)[], today: string
) {
  const selector = target === 'member' ? ownBalanceTarget : staffBalanceTarget;
  const { results } = await db.prepare(`
    SELECT account.id AS target_id, period.*, ${promotionName('period.id')}
    FROM (${selector}) AS account LEFT JOIN memberships AS period ON period.member_id = account.id
    ORDER BY period.start_date, period.end_date_exclusive, period.id`)
    .bind(...bindings).all<{ target_id: string } & Omit<MembershipRow, 'id'> & { id: string | null }>();
  if (!results.length) return undefined;
  const memberships = results.flatMap(row => row.id === null ? [] : [membership(row as MembershipRow, today)]);
  return {
    memberId: results[0].target_id, currency: 'PEN' as const,
    outstandingCentimos: memberships.reduce((sum, row) => sum + row.balanceCentimos, 0),
    overdueCentimos: memberships.reduce((sum, row) => sum + (row.overdue ? row.balanceCentimos : 0), 0),
    memberships
  };
}

const hashSession = async (token: string) => Array.from(
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))),
  byte => byte.toString(16).padStart(2, '0')
).join('');
function catalog(results: Price[]) {
  const prices = new Map(results.map(row => [row.code, row.base_price_centimos]));
  return { plans: durations.map(duration => {
    const basePrice = prices.get(duration.base);
    if (basePrice === undefined) throw new Error('Membership catalog seed missing');
    return asPlan(duration, basePrice);
  }) };
}

export function registerMemberships(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  app.get('/api/v1/plans', async c => c.json(catalog((await c.env.DB.prepare(readPrices).all<Price>()).results), 200));

  app.patch('/api/v1/plans/:basePlanCode/price', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(needsPassword, 403);
    if (actor.role !== 'Admin') return c.json(forbidden, 403);
    const code = basePlan.safeParse(c.req.param('basePlanCode'));
    const body = priceChange.safeParse(await c.req.json().catch(() => null));
    if (!code.success || !body.success) return c.json(invalid, 400);
    const db = c.env.DB;
    const [updated, prices] = await db.batch<Price>([
      db.prepare(`
        UPDATE membership_catalog_prices SET base_price_centimos = ?
        WHERE code = ? AND EXISTS (${adminGuard})`).bind(body.data.basePriceCentimos, code.data,
          actor.sessionHash, actor.id, clock(), actor.password_hash),
      db.prepare(readPrices)
    ]);
    if (updated.meta.changes !== 1) return c.json(forbidden, 403);
    return c.json(catalog(prices.results), 200);
  });

  const sell = (renewal: boolean): MiddlewareHandler<AppEnv> => async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(needsPassword, 403);
    if (actor.role !== 'Admin' && actor.role !== 'Reception') return c.json(forbidden, 403);
    const parsed = sale.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const input = parsed.data;
    if (renewal && input.promotionId !== undefined) return c.json(invalid, 400);
    if (input.manualDiscount && actor.role !== 'Admin') return c.json(forbidden, 403);
    const duration = durations.find(plan => plan.code === input.plan)!;
    const db = c.env.DB;
    const memberId = c.req.param('memberId')!;
    const today = limaCalendar.format(clock());
    if (input.startDate !== undefined && input.startDate < today) return c.json(invalid, 400);
    const latest = renewal ? (await db.prepare(lastEnd).bind(memberId, today).first<string>('max(end_date_exclusive)')) : null;
    const start = latest ?? input.startDate ?? today;
    const end = endOfPeriod(start, duration);
    if (!z.iso.date().safeParse(end).success) return c.json(invalid, 400);
    const plan = await currentPlan(db, input.plan);
    const usable = input.promotionId === undefined ? null
      : [input.promotionId, input.plan, today, today, plan.priceCentimos];
    const promotion = usable && await db.prepare(usablePromotion).bind(...usable).first<{ name: string; price_centimos: number }>();
    if (usable && !promotion) return c.json(promotionUnavailable, 409);
    const applied = promotion ? 0 : Math.max(duration.fixed, input.manualDiscount?.percent ?? 0);
    const price = promotion?.price_centimos ?? discounted(plan.listPriceCentimos, applied);
    const now = clock();
    if (limaCalendar.format(now) !== today) return c.json(conflict, 409);
    const id = crypto.randomUUID();
    const insert = db.prepare(`
      INSERT INTO memberships (id, member_id, plan, start_date, end_date_exclusive, payment_deadline,
        list_price_centimos, fixed_discount_percent, applied_discount_percent, total_centimos,
        manual_discount_percent, manual_discount_reason, created_by, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM members WHERE id = ?) AND EXISTS (${salesGuard})
        AND EXISTS (SELECT 1 FROM membership_catalog_prices WHERE code = ? AND base_price_centimos = ?)
        AND (? = 0 OR (${lastEnd}) IS ?)
        AND NOT EXISTS (
          SELECT 1 FROM memberships WHERE member_id = ? AND cancelled_at IS NULL
            AND start_date < ? AND end_date_exclusive > ?
        ) AND COALESCE((
          SELECT sum(total_centimos - paid_centimos - voided_centimos) FROM memberships WHERE member_id = ?
        ), 0) <= ?${usable ? ` AND EXISTS (${usablePromotion}) AND NOT EXISTS (${unfinished})` : ''}
      RETURNING *`).bind(
        id, memberId, input.plan, start, end, input.paymentDeadline,
        plan.listPriceCentimos, duration.fixed, applied, price, input.manualDiscount?.percent ?? null,
        input.manualDiscount?.reason ?? null, actor.id, now, memberId,
        actor.sessionHash, actor.id, now, actor.password_hash, input.manualDiscount ? 1 : 0,
        plan.base, plan.basePrice, renewal ? 1 : 0, memberId, today, latest,
        memberId, end, start, memberId, Number.MAX_SAFE_INTEGER - price, ...(usable ? [...usable, memberId, today] : [])
      );
    const [sold] = await db.batch<MembershipRow>([insert, ...(usable ? [db.prepare(`
      INSERT INTO membership_promotions (membership_id, promotion_id) SELECT ?, ? WHERE changes() = 1`)
      .bind(id, input.promotionId)] : [])]);
    if (sold.results[0]) return c.json(membership({ ...sold.results[0], promotion_name: promotion?.name ?? null }, today), 201);
    if (!await db.prepare(salesGuard).bind(actor.sessionHash, actor.id, clock(), actor.password_hash,
      input.manualDiscount ? 1 : 0).first()) return c.json(forbidden, 403);
    if (!await db.prepare('SELECT 1 FROM members WHERE id = ?').bind(memberId).first()) return c.json(notFound, 404);
    if (usable && !await db.prepare(usablePromotion).bind(...usable).first()) return c.json(promotionUnavailable, 409);
    if (usable && await db.prepare(unfinished).bind(memberId, today).first()) return c.json(newSalesOnly, 409);
    return c.json(conflict, 409);
  };
  app.post('/api/v1/members/:memberId/memberships', authenticate, sell(false));
  app.post('/api/v1/members/:memberId/memberships/renewals', authenticate, sell(true));

  app.get('/api/v1/memberships/expiring', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(needsPassword, 403);
    if (actor.role !== 'Admin' && actor.role !== 'Reception') return c.json(forbidden, 403);
    const pages = c.req.queries('page') ?? ['1'];
    const offset = (Number(pages[0]) - 1) * 50;
    if (pages.length !== 1 || !/^[1-9]\d*$/.test(pages[0]) || !Number.isSafeInteger(offset)) {
      return c.json(invalid, 400);
    }

    const now = clock();
    const asOfDate = limaCalendar.format(now);
    const session = [actor.sessionHash, actor.id, now, actor.password_hash, 0];
    const db = c.env.DB;
    const { results } = await db.prepare(`
      SELECT m.member_id AS memberId, person.name AS memberName, m.plan AS planCode,
             m.end_date_exclusive AS endDateExclusive
      FROM memberships AS m JOIN members AS person ON person.id = m.member_id
      WHERE EXISTS (${salesGuard})
        AND m.cancelled_at IS NULL AND m.start_date <= ?
        AND m.end_date_exclusive > ? AND m.end_date_exclusive <= date(?, '+7 days')
        AND NOT EXISTS (
          SELECT 1 FROM memberships AS successor
          WHERE successor.member_id = m.member_id AND successor.cancelled_at IS NULL
            AND successor.start_date = m.end_date_exclusive
        )
      ORDER BY m.end_date_exclusive, m.member_id
      LIMIT 51 OFFSET ?`).bind(...session, asOfDate, asOfDate, asOfDate, offset).all();
    if (!results.length && !await db.prepare(salesGuard).bind(...session).first()) return c.json(forbidden, 403);
    c.header('Cache-Control', 'no-store');
    return c.json({ asOfDate, plans: results.slice(0, 50), hasMore: results.length > 50 }, 200);
  });

  app.get('/api/v1/members/:memberId/balance', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(needsPassword, 403);
    if (actor.role !== 'Admin' && actor.role !== 'Reception') return c.json(forbidden, 403);
    const now = clock();
    const session = [actor.sessionHash, actor.id, now, actor.password_hash, 0];
    const db = c.env.DB;
    const result = await readBalance(db, 'staff', [c.req.param('memberId'), ...session], limaCalendar.format(now));
    if (result) return c.json(result, 200);
    if (!await db.prepare(salesGuard).bind(...session).first()) return c.json(forbidden, 403);
    return c.json(notFound, 404);
  });

  app.get('/api/v1/me/balance', async c => {
    const cookies = (c.req.header('cookie') ?? '').split(';').map(x => x.trim()).filter(x => x.startsWith('session='));
    const token = cookies.length === 1 ? cookies[0].slice(8) : '';
    if (!/^[0-9a-f]{64}$/.test(token)) return c.json(unauthorized, 401);
    const hash = await hashSession(token);
    const now = clock();
    const result = await readBalance(c.env.DB, 'member', [hash, now], limaCalendar.format(now));
    if (!result) return c.json(unauthorized, 401);
    return c.json(result, 200);
  });

  app.patch('/api/v1/memberships/:membershipId/payment-deadline', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(needsPassword, 403);
    if (actor.role !== 'Admin') return c.json(forbidden, 403);
    const parsed = changeDeadline.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const id = c.req.param('membershipId');
    const now = clock();
    const today = limaCalendar.format(now);
    const db = c.env.DB;
    const session = [actor.sessionHash, actor.id, now, actor.password_hash];
    const { paymentDeadline, reason } = parsed.data;
    const [updated] = await db.batch<MembershipRow>([
      db.prepare(`
        UPDATE memberships SET payment_deadline = ?
        WHERE id = ? AND cancelled_at IS NULL AND total_centimos > paid_centimos + voided_centimos
          AND EXISTS (${adminGuard})
        RETURNING *, ${promotionName('memberships.id')}`).bind(paymentDeadline, id, ...session),
      db.prepare(`
        INSERT INTO membership_events (id, membership_id, staff_id, action, reason, payment_deadline, created_at)
        SELECT ?, ?, ?, 'deadline_change', ?, ?, ? WHERE changes() = 1`)
        .bind(crypto.randomUUID(), id, actor.id, reason, paymentDeadline, now)
    ]);
    if (updated.results[0]) return c.json(membership(updated.results[0], today), 200);
    if (!await db.prepare(adminGuard).bind(...session).first()) return c.json(forbidden, 403);
    if (!await db.prepare('SELECT 1 FROM memberships WHERE id = ?').bind(id).first()) return c.json(notFound, 404);
    return c.json(conflict, 409);
  });

  app.post('/api/v1/memberships/:membershipId/cancellation', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(needsPassword, 403);
    if (actor.role !== 'Admin') return c.json(forbidden, 403);
    const parsed = cancel.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    const id = c.req.param('membershipId');
    const now = clock();
    const today = limaCalendar.format(now);
    const db = c.env.DB;
    const session = [actor.sessionHash, actor.id, now, actor.password_hash];
    const [updated, , scheduled] = await db.batch<MembershipRow & { has_scheduled: number }>([
      db.prepare(`
        UPDATE memberships SET cancelled_at = ?, cancelled_by = ?, cancellation_reason = ?,
          voided_centimos = total_centimos - paid_centimos
        WHERE id = ? AND cancelled_at IS NULL AND EXISTS (${adminGuard})
        RETURNING *, ${promotionName('memberships.id')}`).bind(now, actor.id, parsed.data.reason, id, ...session),
      db.prepare(`
        INSERT INTO membership_events (id, membership_id, staff_id, action, reason, created_at)
        SELECT ?, ?, ?, 'cancel', ?, ? WHERE changes() = 1`)
        .bind(crypto.randomUUID(), id, actor.id, parsed.data.reason, now),
      db.prepare(`
        SELECT EXISTS (
          SELECT 1 FROM memberships AS other
          WHERE other.member_id = (SELECT member_id FROM memberships WHERE id = ?)
            AND other.id <> ? AND other.cancelled_at IS NULL AND other.start_date > ?
        ) AS has_scheduled`).bind(id, id, today)
    ]);
    if (updated.results[0]) return c.json({
      membership: membership(updated.results[0], today), cancelledAt: new Date(now).toISOString(),
      cancelledBy: actor.id, reason: parsed.data.reason, hasScheduledMemberships: scheduled.results[0].has_scheduled === 1
    }, 200);
    if (!await db.prepare(adminGuard).bind(...session).first()) return c.json(forbidden, 403);
    if (!await db.prepare('SELECT 1 FROM memberships WHERE id = ?').bind(id).first()) return c.json(notFound, 404);
    return c.json(conflict, 409);
  });
}
