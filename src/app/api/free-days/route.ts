import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { coworkingsData } from '@/lib/data/coworkings';
import {
  FREE_DAY_LIMITS, FREE_DAY_PROMO_DAYS, STATUS_LABEL, addDays, bookFreeDay, promoUsed, dateToDay, dayToDate, isValidDay, periodOf, pragueDay, remainingInMonth,
  type FreeVisitStatus,
} from '@/lib/free-day/core';
import {
  ensureProfileId, entitlementFor, errorResponse, getSessionUser, memberContext, notifyBooked, resolveCoworking,
} from '@/lib/free-day/server';

export const dynamic = 'force-dynamic';

/** GET /api/free-days - moje rezervace a zbývající nárok. */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Nepřihlášen' }, { status: 401 });
    const ctx = await memberContext(user.id, user.role);
    const today = pragueDay(new Date());
    const rows = ctx.profileId
      ? await prisma.freeVisit.findMany({
          where: { profileId: ctx.profileId, visitDate: { gte: dayToDate(`${periodOf(today).year - 1}-01-01`) } },
          orderBy: { visitDate: 'desc' },
          take: 100,
        })
      : [];
    const mine = rows.map((r) => ({ coworkingSlug: r.coworkingSlug, day: dateToDay(r.visitDate), status: r.status }));
    const nextMonth = addDays(`${today.slice(0, 7)}-01`, 32).slice(0, 7) + '-01';
    const ent = entitlementFor(ctx, today);
    const promo = ent.ok && ent.kind === 'promo' && ent.promoUntil
      ? { until: ent.promoUntil, remaining: Math.max(0, FREE_DAY_PROMO_DAYS - promoUsed(mine, ent.promoUntil)) }
      : null;
    return NextResponse.json({
      entitled: ent.ok,
      entitlementMessage: ent.ok ? null : ent.message,
      promo,
      horizonDays: FREE_DAY_LIMITS.horizonDays,
      limits: { perMonth: FREE_DAY_LIMITS.perMonth, perCoworkingQuarter: FREE_DAY_LIMITS.perCoworkingQuarter, perCoworkingYear: FREE_DAY_LIMITS.perCoworkingYear },
      remainingThisMonth: remainingInMonth(mine, today),
      remainingNextMonth: remainingInMonth(mine, nextMonth),
      visits: rows.map((r) => {
        const base = coworkingsData.find((c) => c.slug === r.coworkingSlug);
        const day = dateToDay(r.visitDate);
        return {
          id: r.id,
          date: day,
          code: r.status === 'booked' || r.status === 'checked_in' ? r.code : null,
          status: r.status,
          statusLabel: STATUS_LABEL[r.status as FreeVisitStatus] ?? r.status,
          coworkingSlug: r.coworkingSlug,
          coworkingName: base?.name ?? r.coworkingSlug,
          canCancel: r.status === 'booked' && day >= today,
        };
      }),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/free-days { slug, date: "YYYY-MM-DD" } - rezervace dne zdarma. */
export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Pro rezervaci dne zdarma se přihlaste.', code: 'not_logged_in' }, { status: 401 });

    const body = await req.json().catch(() => null);
    const date = body?.date;
    if (!isValidDay(date)) return NextResponse.json({ error: 'Neplatné datum.', code: 'invalid_date' }, { status: 400 });
    const cw = await resolveCoworking(body?.slug);
    if (!cw) return NextResponse.json({ error: 'Coworking nenalezen.' }, { status: 404 });

    const ctx = await memberContext(user.id, user.role);
    const entitlement = entitlementFor(ctx, date);
    // Neplatícímu nezakládáme profil, rovnou odmítneme (stejná hláška jako z core).
    if (!entitlement.ok) return NextResponse.json({ error: entitlement.message, code: entitlement.reason }, { status: 403 });

    const profileId = ctx.profileId ?? (await ensureProfileId(user.id));
    const visit = await bookFreeDay(prisma, { profileId, coworkingSlug: cw.slug, day: date, now: new Date(), entitlement });

    await notifyBooked({ cw, day: visit.day, code: visit.code, memberEmail: user.email, memberName: user.name });
    return NextResponse.json({ ok: true, visit: { id: visit.id, date: visit.day, code: visit.code, coworkingName: cw.name } }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
