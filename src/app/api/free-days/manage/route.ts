import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  FREE_DAY_LIMITS, STATUS_LABEL, addDays, checkInFreeDay, dateToDay, dayToDate, markNoShow, normalizeCode, pragueDay,
  type FreeVisitStatus,
} from '@/lib/free-day/core';
import {
  canManageFreeDay, entitlementForProfile, errorResponse, getSessionUser, resolveCoworking, type SessionUser,
} from '@/lib/free-day/server';

export const dynamic = 'force-dynamic';

async function authorize(slugParam: unknown): Promise<{ user: SessionUser; slug: string } | NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Nepřihlášen' }, { status: 401 });
  const cw = await resolveCoworking(slugParam);
  if (!cw) return NextResponse.json({ error: 'Coworking nenalezen' }, { status: 404 });
  if (!(await canManageFreeDay(user, cw.slug))) {
    return NextResponse.json({ error: 'Nemáte oprávnění k tomuto coworkingu' }, { status: 403 });
  }
  return { user, slug: cw.slug };
}

/** GET /api/free-days/manage?slug=X - nastavení a rezervace (14 dní zpět, 30 dopředu). */
export async function GET(req: NextRequest) {
  try {
    const auth = await authorize(req.nextUrl.searchParams.get('slug'));
    if (auth instanceof NextResponse) return auth;
    const today = pragueDay(new Date());
    const [setting, rows] = await Promise.all([
      prisma.freeDaySetting.findUnique({ where: { coworkingSlug: auth.slug } }),
      prisma.freeVisit.findMany({
        where: {
          coworkingSlug: auth.slug,
          visitDate: { gte: dayToDate(addDays(today, -14)), lte: dayToDate(addDays(today, FREE_DAY_LIMITS.horizonDays)) },
        },
        orderBy: [{ visitDate: 'asc' }, { createdAt: 'asc' }],
        // Recepci stačí jméno a kód, e-mail ani telefon člena sem nepatří.
        select: { id: true, visitDate: true, status: true, code: true, profile: { select: { user: { select: { name: true } } } } },
      }),
    ]);
    return NextResponse.json({
      today,
      setting: { enabled: setting?.enabled ?? false, dailyCapacity: setting?.dailyCapacity ?? 1 },
      maxDailyCapacity: FREE_DAY_LIMITS.maxDailyCapacity,
      lateCheckInDays: FREE_DAY_LIMITS.lateCheckInDays,
      visits: rows.map((r) => ({
        id: r.id,
        date: dateToDay(r.visitDate),
        status: r.status,
        statusLabel: STATUS_LABEL[r.status as FreeVisitStatus] ?? r.status,
        code: r.code,
        memberName: r.profile.user.name || 'Člen bez jména',
      })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/** PUT /api/free-days/manage { slug, enabled, dailyCapacity } - nastavení. */
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const auth = await authorize(body?.slug);
    if (auth instanceof NextResponse) return auth;
    const enabled = body?.enabled;
    const cap = body?.dailyCapacity;
    if (typeof enabled !== 'boolean' || !Number.isInteger(cap) || cap < 1 || cap > FREE_DAY_LIMITS.maxDailyCapacity) {
      return NextResponse.json({ error: `Kapacita musí být celé číslo 1 až ${FREE_DAY_LIMITS.maxDailyCapacity}.` }, { status: 400 });
    }
    const s = await prisma.freeDaySetting.upsert({
      where: { coworkingSlug: auth.slug },
      update: { enabled, dailyCapacity: cap, updatedById: auth.user.id },
      create: { coworkingSlug: auth.slug, enabled, dailyCapacity: cap, updatedById: auth.user.id },
    });
    return NextResponse.json({ ok: true, setting: { enabled: s.enabled, dailyCapacity: s.dailyCapacity } });
  } catch (e) {
    return errorResponse(e);
  }
}

/**
 * POST /api/free-days/manage
 *   { slug, action: 'checkin', code }  - potvrzení příchodu podle kódu
 *   { slug, action: 'no_show', id }    - nedostavil se (až po dni návštěvy)
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const auth = await authorize(body?.slug);
    if (auth instanceof NextResponse) return auth;
    const now = new Date();

    if (body?.action === 'checkin') {
      const code = normalizeCode(body.code);
      if (!code) return NextResponse.json({ error: 'Zadejte kód rezervace.' }, { status: 400 });
      const v = await checkInFreeDay(prisma, {
        coworkingSlug: auth.slug,
        code,
        actorId: auth.user.id,
        now,
        memberEntitled: ({ profileId, day }) => entitlementForProfile(profileId, day),
      });
      return NextResponse.json({ ok: true, id: v.id, date: dateToDay(v.visitDate) });
    }
    if (body?.action === 'no_show') {
      if (typeof body.id !== 'string') return NextResponse.json({ error: 'Chybí rezervace.' }, { status: 400 });
      await markNoShow(prisma, { coworkingSlug: auth.slug, visitId: body.id, actorId: auth.user.id, now });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: 'Neznámá akce.' }, { status: 400 });
  } catch (e) {
    return errorResponse(e);
  }
}
