import { NextResponse } from 'next/server';
import { coworkingsData } from '@/lib/data/coworkings';
import { prisma } from '@/lib/prisma';

// Always serve fresh data — never serve a cached build-time snapshot
export const dynamic = 'force-dynamic';

/**
 * GET /api/coworkings
 * Public endpoint: returns all coworkings with DB overrides merged.
 * Mirrors /api/admin/coworkings but requires no authentication.
 */
export async function GET() {
  try {
    // Load DB overrides
    let overrides: Record<string, Record<string, unknown>> = {};
    try {
      const edits = await prisma.coworkingEdit.findMany();
      for (const edit of edits) {
        const data = { ...(edit.data as Record<string, unknown>) };
        // Admin UI ukládá fotky jako base64 data: URI (~stovky kB/kus) —
        // do veřejného listingu nepatří, jinak je payload obří.
        if (Array.isArray(data.photos)) {
          const photos = (data.photos as Array<{ url?: unknown }>).filter(
            (p) => !(typeof p?.url === 'string' && p.url.startsWith('data:'))
          );
          if (photos.length > 0) {
            data.photos = photos;
          } else {
            // Prázdné pole by přebilo statická data — smazat klíč, ať platí fallback
            delete data.photos;
          }
        }
        overrides[edit.coworkingSlug] = data;
      }
    } catch {
      // DB unavailable — serve static data as-is
    }

    // Merge overrides into static data; filter deleted + closed (isActive === false)
    const merged = coworkingsData
      .map((cw) => {
        const override = overrides[cw.slug];
        return override ? { ...cw, ...override } : cw;
      })
      .filter((cw) => {
        const c = cw as unknown as Record<string, unknown>;
        return !c.deleted && c.isActive !== false;
      });

    return NextResponse.json(merged, {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
    });
  } catch (error) {
    console.error('Error fetching coworkings:', error);
    // Graceful fallback to static data (i tady skrýt zavřené)
    return NextResponse.json(
      coworkingsData.filter((cw) => (cw as unknown as Record<string, unknown>).isActive !== false)
    );
  }
}
