import type { Hono, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './index.js';
import { adminGuard, conflict, currentPlan, forbidden, invalid, limaCalendar, needsPassword, notFound, planCode } from './memberships.js';

const input = z.strictObject({
  name: z.string().trim().min(1).max(80),
  plan: planCode,
  priceCentimos: z.number().int().min(1),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  condition: z.string().trim().min(1).max(200).optional()
}).refine(value => value.startDate <= value.endDate);
const notCheaper = { code: 'promotion_not_cheaper', message: 'Promotion price must be below the current plan price.' };

type PromotionRow = {
  id: string; name: string; plan: string; price_centimos: number; start_date: string; end_date: string; condition: string | null;
};
const promotion = (row: PromotionRow, today: string) => ({
  id: row.id, name: row.name, plan: row.plan, currency: 'PEN' as const, priceCentimos: row.price_centimos,
  startDate: row.start_date, endDate: row.end_date, condition: row.condition,
  status: today < row.start_date ? 'scheduled' : 'active'
});

export function registerPromotions(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  app.get('/api/v1/promotions', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(needsPassword, 403);
    if (actor.role !== 'Admin' && actor.role !== 'Reception') return c.json(forbidden, 403);
    const today = limaCalendar.format(clock());
    const { results } = await c.env.DB.prepare(`
      SELECT * FROM promotions WHERE ended_at IS NULL AND end_date >= ? ORDER BY start_date, created_at, id`)
      .bind(today).all<PromotionRow>();
    return c.json({ canManage: actor.role === 'Admin', promotions: results.map(row => promotion(row, today)) }, 200);
  });

  app.post('/api/v1/promotions', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(needsPassword, 403);
    if (actor.role !== 'Admin') return c.json(forbidden, 403);
    const parsed = input.safeParse(await c.req.json().catch(() => null));
    const now = clock();
    const today = limaCalendar.format(now);
    if (!parsed.success || parsed.data.endDate < today) return c.json(invalid, 400);
    const { name, plan, priceCentimos, startDate, endDate, condition } = parsed.data;
    const db = c.env.DB;
    const current = await currentPlan(db, plan);
    if (priceCentimos >= current.priceCentimos) return c.json(notCheaper, 409);
    const session = [actor.sessionHash, actor.id, now, actor.password_hash];
    const created = await db.prepare(`
      INSERT INTO promotions (id, name, plan, price_centimos, start_date, end_date, condition, created_by, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (${adminGuard})
        AND EXISTS (SELECT 1 FROM membership_catalog_prices WHERE code = ? AND base_price_centimos = ?)
      RETURNING *`).bind(crypto.randomUUID(), name, plan, priceCentimos, startDate, endDate, condition ?? null, actor.id, now,
        ...session, current.base, current.basePrice).first<PromotionRow>();
    if (created) return c.json(promotion(created, today), 201);
    if (!await db.prepare(adminGuard).bind(...session).first()) return c.json(forbidden, 403);
    return c.json(conflict, 409);
  });

  app.post('/api/v1/promotions/:promotionId/end', authenticate, async c => {
    const actor = c.get('actor');
    if (actor.must_change_password) return c.json(needsPassword, 403);
    if (actor.role !== 'Admin') return c.json(forbidden, 403);
    const id = c.req.param('promotionId');
    const now = clock();
    const session = [actor.sessionHash, actor.id, now, actor.password_hash];
    const db = c.env.DB;
    const ended = await db.prepare(`
      UPDATE promotions SET ended_at = ?, ended_by = ?
      WHERE id = ? AND ended_at IS NULL AND end_date >= ? AND EXISTS (${adminGuard})`)
      .bind(now, actor.id, id, limaCalendar.format(now), ...session).run();
    if (ended.meta.changes === 1) return c.body(null, 204);
    if (!await db.prepare(adminGuard).bind(...session).first()) return c.json(forbidden, 403);
    if (!await db.prepare('SELECT 1 FROM promotions WHERE id = ?').bind(id).first()) return c.json(notFound, 404);
    return c.json(conflict, 409);
  });
}
