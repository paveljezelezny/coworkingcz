import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  COUNTED_STATUSES, FREE_DAY_LIMITS, FREE_DAY_PROMO_DAYS, addDays, promoUsed, dateToDay, dayToDate, evaluateBooking, periodOf, pragueDay, remainingInMonth,
} from '@/lib/free-day/core';
import { entitlementFor, errorResponse, getSessionUser, memberContext, resolveCoworking } from '@/lib/free-day/server';

export const dynamic = 'force-dynamic';

/**
 * GET /api/free-days/availability?slug=X
 * Volné dny zdarma v coworku na dnes až dnes+30. Přihlášenému k tomu u každého
 * dne řekne, jestli si ho může vzít a proč ne. Anonym vidí jen obsazenost.
 */
export async function GET(req: NextRequest) {
  try {
    const cw = await resolveCoworking(req.nextUrl.searchParams.get('slug'));
    if (!cw) return NextResponse.json({ error: 'Coworking nenalezen' }, { status: 404 });

    const setting = await prisma.freeDaySetting.findUnique({ where: { coworkingSlug: cw.slug } });
    if (!setting?.enabled) return NextResponse.json({ enabled: false });

    const now = new Date();
    const today = pragueDay(now);
    const last = addDays(today, FREE_DAY_LIMITS.horizonDays);

    const taken = await prisma.freeVisit.groupBy({
      by: ['visitDate'],
      where: { coworkingSlug: cw.slug, status: { in: COUNTED_STATUSES }, visitDate: { gte: dayToDate(today), lte: dayToDate(last) } },
      _count: { _all: true },
    });
    const takenByDay = new Map(taken.map((t) => [dateToDay(t.visitDate), t._count._all]));

    const user = await getSessionUser();
    const ctx = user ? await memberContext(user.id, user.role) : null;
    const mineRows = ctx?.profileId
      ? await prisma.freeVisit.findMany({
          where: { profileId: ctx.profileId, visitDate: { gte: dayToDate(`${periodOf(today).year - 1}-01-01`) } },
          select: { id: true, coworkingSlug: true, visitDate: true, status: true, code: true },
          orderBy: { visitDate: 'asc' },
        })
      : [];
    const mine = mineRows.map((r) => ({ coworkingSlug: r.coworkingSlug, day: dateToDay(r.visitDate), status: r.status }));

    const entToday = user ? entitlementFor(ctx, today) : null;
    const promo = entToday?.ok && entToday.kind === 'promo' && entToday.promoUntil
      ? { until: entToday.promoUntil, remaining: Math.max(0, FREE_DAY_PROMO_DAYS - promoUsed(mine, entToday.promoUntil)) }
      : null;

    const days = [];
    for (let d = today; d <= last; d = addDays(d, 1)) {
      const takenThatDay = takenByDay.get(d) ?? 0;
      const check = evaluateBooking({
        day: d, today, coworkingSlug: cw.slug, setting, takenThatDay, entitlement: entitlementFor(ctx, d), mine,
      });
      days.push({
        date: d,
        free: Math.max(0, setting.dailyCapacity - takenThatDay),
        ok: check.ok,
        reason: check.ok ? null : check.reason,
        message: check.ok ? null : check.message,
      });
    }

    return NextResponse.json({
      enabled: true,
      coworking: { name: cw.name },
      capacity: setting.dailyCapacity,
      loggedIn: !!user,
      limits: { perMonth: FREE_DAY_LIMITS.perMonth, perCoworkingQuarter: FREE_DAY_LIMITS.perCoworkingQuarter, perCoworkingYear: FREE_DAY_LIMITS.perCoworkingYear },
      remainingThisMonth: user && !promo ? remainingInMonth(mine, today) : null,
      // Neplatící coworker v období zdarma: jeden den celkem
      promo,
      horizonDays: FREE_DAY_LIMITS.horizonDays,
      days,
      // Moje nadcházející rezervace v tomto coworku (kvůli kódu a zrušení přímo z detailu)
      myHere: mineRows
        .filter((r) => r.coworkingSlug === cw.slug && r.status === 'booked' && dateToDay(r.visitDate) >= today)
        .map((r) => ({ id: r.id, date: dateToDay(r.visitDate), code: r.code })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
