import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { coworkingsData } from '@/lib/data/coworkings';
import { prisma } from '@/lib/prisma';

// Always fetch live data — never serve a cached build-time snapshot
export const dynamic = 'force-dynamic';

interface CoworkingWithOverride {
  [key: string]: any;
  deleted?: boolean;
}

/**
 * GET /api/admin/coworkings
 * Returns all coworkings with DB overrides merged — vyžaduje super_admin session.
 * Veřejný katalog používá /api/coworkings (filtruje isActive a ořezává base64 fotky).
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user as any)?.role !== 'super_admin') {
      return NextResponse.json({ error: 'Přístup odmítnut' }, { status: 403 });
    }

    // Get all coworkings from static data
    let result = [...coworkingsData];

    // Fetch DB overrides if possible
    let overrides: Record<string, any> = {};
    try {
      const edits = await prisma.coworkingEdit.findMany();
      for (const edit of edits) {
        overrides[edit.coworkingSlug] = edit.data;
      }
    } catch (dbError) {
      // Gracefully handle DB connection failure
      console.warn('DB unavailable, using static data only:', dbError);
    }

    // Merge overrides into results
    const merged = result.map((cw) => {
      const override = overrides[cw.slug];
      if (override) {
        return { ...cw, ...override };
      }
      return cw;
    });

    // Filter out deleted coworkings for the list view.
    // NOTE: the DELETE handler writes `deleted: true` into the override JSON,
    // so this filter MUST read `deleted` (not `isDeleted`) to take effect.
    const visible = merged.filter((cw: CoworkingWithOverride) => !cw.deleted);

    return NextResponse.json(visible, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Error fetching coworkings:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
