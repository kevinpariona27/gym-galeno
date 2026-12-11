import type { Hono, MiddlewareHandler } from 'hono';
import type { AppEnv } from './index.js';
import { dates } from './entry-preflight.js';
import { entrySessionHash } from './entry-qr.js';

const monthPattern = /^(?!0000)[0-9]{4}-(0[1-9]|1[0-2])$/;

export function registerMemberAttendance(app: Hono<AppEnv>, authenticate: MiddlewareHandler<AppEnv>, clock: () => number) {
  app.get('/api/v1/me/attendance', async c => {
    const now = clock();
    const db = c.env.DB;
    const sessionHash = await entrySessionHash(c.req.header('cookie'));
    const member = sessionHash ? await db.prepare(`
      SELECT member_id FROM member_sessions WHERE token_hash = ? AND expires_at > ?
    `).bind(sessionHash, now).first<{ member_id: string }>() : null;
    if (!member) {
      const response = await authenticate(c, async () => {
        c.res = c.json({ code: 'forbidden', message: 'Access denied.' }, 403);
      });
      return response ?? c.res;
    }

    const query = new URL(c.req.url).searchParams;
    const [today] = dates(now);
    const month = query.get('month') ?? today.slice(0, 7);
    if ([...query.keys()].some(key => key !== 'month') || query.getAll('month').length > 1 ||
      month.length !== 7 || !monthPattern.test(month)) {
      return c.json({ code: 'invalid_request', message: 'Invalid request.' }, 400);
    }

    // The unique member/date key supports both the month range and one lookup
    // per streak day. Recursion stops at the first missing date.
    const calendar = await db.prepare(`
      WITH RECURSIVE anchor(local_date) AS (
        SELECT local_date FROM attendance
        WHERE member_id = ?1 AND local_date BETWEEN date(?2, '-1 day') AND ?2
        ORDER BY local_date DESC LIMIT 1
      ), streak(local_date) AS (
        SELECT local_date FROM anchor
        UNION ALL
        SELECT previous.local_date FROM streak
        JOIN attendance previous ON previous.member_id = ?1
          AND previous.local_date = date(streak.local_date, '-1 day')
      )
      SELECT (SELECT count(*) FROM streak) AS currentStreak,
        (SELECT json_group_array(local_date) FROM (
          SELECT local_date FROM attendance
          WHERE member_id = ?1 AND local_date BETWEEN ?3 AND min(?4, ?2)
          ORDER BY local_date
        )) AS dates
    `).bind(member.member_id, today, `${month}-01`, `${month}-31`)
      .first<{ currentStreak: number; dates: string }>();
    if (!calendar) throw new Error('Attendance aggregate missing.');
    return c.json({ month, dates: JSON.parse(calendar.dates) as string[], currentStreak: calendar.currentStreak });
  });
}
