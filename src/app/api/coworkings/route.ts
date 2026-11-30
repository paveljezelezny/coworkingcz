import { NextResponse } from 'next/server';
import { coworkingsData } from '@/lib/data/coworkings';
import { prisma } from '@/lib/prisma';

// Always serve fresh data - never serve a cached build-time snapshot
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
    // Veřejný slug (customSlug) - odkazy na detail se mají stavět z něj,
    // jinak každý klik v katalogu projde 301 přesměrováním.
    const publicSlugs: Record<string, string> = {};
    // Bez overridů nevidíme soft-delete ani zavření nastavené v adminu
    let overridesLoaded = true;
    try {
      const edits = await prisma.coworkingEdit.findMany();
      for (const edit of edits) {
        const data = { ...(edit.data as Record<string, unknown>) };
        // Admin UI ukládá fotky jako base64 data: URI (~stovky kB/kus) -
        // do veřejného listingu nepatří, jinak je payload obří.
        if (Array.isArray(data.photos)) {
          const photos = (data.photos as Array<{ url?: unknown }>).filter(
            (p) => !(typeof p?.url === 'string' && p.url.startsWith('data:'))
          );
          if (photos.length > 0) {
            data.photos = photos;
          } else {
            // Prázdné pole by přebilo statická data - smazat klíč, ať platí fallback
            delete data.photos;
          }
        }
        overrides[edit.coworkingSlug] = data;
        if (edit.customSlug) publicSlugs[edit.coworkingSlug] = edit.customSlug;
      }
    } catch (dbError) {
      overridesLoaded = false;
      // Statická data posíláme dál (katalog stojí na nich a zavřené provozy
      // v nich mají isActive: false), ale chybu zalogujeme a odpověď necháme
      // mimo CDN - jinak by se nefiltrovaný seznam zakešoval na minutu.
      console.error('[/api/coworkings] overrides unavailable:', dbError);
    }

    // Merge overrides into static data; filter deleted + closed (isActive === false)
    const merged = coworkingsData
      .map((cw) => {
        const override = overrides[cw.slug];
        const base = override ? { ...cw, ...override } : cw;
        return { ...base, publicSlug: publicSlugs[cw.slug] ?? cw.slug };
      })
      .filter((cw) => {
        const c = cw as unknown as Record<string, unknown>;
        return !c.deleted && c.isActive !== false;
      });

    return NextResponse.json(merged, {
      headers: {
        'Cache-Control': overridesLoaded
          ? 'public, s-maxage=60, stale-while-revalidate=300'
          : 'no-store',
      },
    });
  } catch (error) {
    console.error('Error fetching coworkings:', error);
    // Graceful fallback to static data (i tady skrýt zavřené).
    // Chybí overridy, takže odpověď do CDN nepatří.
    return NextResponse.json(
      coworkingsData
        .filter((cw) => (cw as unknown as Record<string, unknown>).isActive !== false)
        .map((cw) => ({ ...cw, publicSlug: cw.slug })),
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
