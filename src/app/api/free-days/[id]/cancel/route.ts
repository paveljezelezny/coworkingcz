import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { cancelFreeDay, dateToDay } from '@/lib/free-day/core';
import { errorResponse, getSessionUser, notifyCancelled, resolveCoworking } from '@/lib/free-day/server';

export const dynamic = 'force-dynamic';

/** POST /api/free-days/[id]/cancel - člen ruší svou rezervaci (super_admin kteroukoli). */
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ error: 'Nepřihlášen' }, { status: 401 });
    const profile = await prisma.coworkerProfile.findUnique({ where: { userId: user.id }, select: { id: true } });

    const visit = await cancelFreeDay(prisma, {
      visitId: String(params.id),
      profileId: profile?.id ?? null,
      actorId: user.id,
      isSuperAdmin: user.role === 'super_admin',
      now: new Date(),
    });

    // E-mail jde vlastníkovi rezervace (u zásahu super_admina ne na jeho adresu)
    const owner = await prisma.coworkerProfile.findUnique({
      where: { id: visit.profileId },
      select: { user: { select: { email: true, name: true } } },
    });
    const cw = await resolveCoworking(visit.coworkingSlug);
    if (cw) {
      await notifyCancelled({ cw, day: dateToDay(visit.visitDate), code: visit.code, memberEmail: owner?.user.email ?? null, memberName: owner?.user.name ?? null });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
