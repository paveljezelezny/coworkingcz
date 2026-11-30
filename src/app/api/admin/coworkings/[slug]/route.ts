import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { coworkingsData } from '@/lib/data/coworkings';
import { prisma } from '@/lib/prisma';

// Give Vercel 30s - needed when payload contains compressed photo base64
export const maxDuration = 30;

interface RouteParams {
  params: { slug: string };
}

/**
 * GET /api/admin/coworkings/[slug]
 * Returns a single coworking with DB overrides merged - vyžaduje super_admin session
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    // Auth: pouze super_admin - odpověď obsahuje adminské příznaky (deleted,
    // isActive, isVerified) i base64 fotky, které veřejné /api/coworkings
    // záměrně filtruje a ořezává
    const session = await getServerSession(authOptions);
    if (!session || (session.user as any)?.role !== 'super_admin') {
      return NextResponse.json({ error: 'Přístup odmítnut' }, { status: 403 });
    }

    const base = coworkingsData.find((cw) => cw.slug === params.slug);
    if (!base) {
      return NextResponse.json({ error: 'Coworking not found' }, { status: 404 });
    }

    let override = null;
    try {
      const edit = await prisma.coworkingEdit.findUnique({
        where: { coworkingSlug: params.slug },
      });
      if (edit) {
        override = edit.data;
      }
    } catch (dbError) {
      console.warn('DB unavailable, using static data only:', dbError);
    }

    const result = override ? { ...base, ...(override as object) } : base;
    return NextResponse.json(result);
  } catch (error) {
    console.error('Error fetching coworking:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * PUT /api/admin/coworkings/[slug]
 * Saves edits - vyžaduje super_admin session
 */
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    // Auth: pouze super_admin
    const session = await getServerSession(authOptions);
    if (!session || (session.user as any)?.role !== 'super_admin') {
      return NextResponse.json({ error: 'Přístup odmítnut' }, { status: 403 });
    }

    const userId = (session.user as any)?.id as string;
    if (!userId) {
      return NextResponse.json({ error: 'Chybí userId v session' }, { status: 401 });
    }

    const body = await request.json();

    const base = coworkingsData.find((cw) => cw.slug === params.slug);
    if (!base) {
      return NextResponse.json({ error: 'Coworking not found' }, { status: 404 });
    }

    // Merge přes existující override - admin edit nesmí smazat dřívější klíče.
    // userId se nastavuje jen při create: vlastnictví drží approved CoworkingClaim
    // a přepis userId na admina by majiteli vzal přístup do /spravce.
    const existing = await prisma.coworkingEdit.findUnique({
      where: { coworkingSlug: params.slug },
      select: { data: true },
    });
    const prior = (existing?.data as Record<string, unknown> | null) ?? {};
    const mergedData = { ...prior, ...body };

    await prisma.coworkingEdit.upsert({
      where: { coworkingSlug: params.slug },
      update: {
        data: mergedData,
      },
      create: {
        coworkingSlug: params.slug,
        data: mergedData,
        userId,
      },
    });

    const merged = { ...base, ...mergedData };
    return NextResponse.json(merged);
  } catch (error: any) {
    console.error('PUT coworking error:', error);
    return NextResponse.json(
      { error: error?.message ?? 'Chyba při ukládání' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/admin/coworkings/[slug]
 * Marks coworking as deleted - vyžaduje super_admin session
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user as any)?.role !== 'super_admin') {
      return NextResponse.json({ error: 'Přístup odmítnut' }, { status: 403 });
    }

    const userId = (session.user as any)?.id as string;
    if (!userId) {
      return NextResponse.json({ error: 'Chybí userId v session' }, { status: 401 });
    }

    const base = coworkingsData.find((cw) => cw.slug === params.slug);
    if (!base) {
      return NextResponse.json({ error: 'Coworking not found' }, { status: 404 });
    }

    // Preserve any prior override data - merge rather than overwrite, so a soft
    // delete doesn't wipe phone/photos/etc. set by earlier edits (that way if
    // the coworking is ever un-deleted the edits are still there).
    const existing = await prisma.coworkingEdit.findUnique({
      where: { coworkingSlug: params.slug },
      select: { data: true },
    });
    const prior = (existing?.data as Record<string, unknown> | null) ?? {};
    const mergedData = { ...prior, deleted: true };

    // userId jen při create - nepřepisovat vlastníka na admina (viz PUT)
    await prisma.coworkingEdit.upsert({
      where: { coworkingSlug: params.slug },
      update: { data: mergedData },
      create: { coworkingSlug: params.slug, data: mergedData, userId },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('DELETE coworking error:', error);
    return NextResponse.json(
      { error: error?.message ?? 'Chyba při mazání' },
      { status: 500 }
    );
  }
}
