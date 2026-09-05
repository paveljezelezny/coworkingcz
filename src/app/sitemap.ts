import { MetadataRoute } from 'next';
import { coworkingsData } from '@/lib/data/coworkings';
import { prisma } from '@/lib/prisma';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://www.coworkings.cz';

  // DB overridy: skrýt smazané/zavřené, URL stavět z customSlug.
  // Při chybě DB fallback na statická data — sitemap nesmí spadnout.
  const editsBySlug = new Map<
    string,
    { customSlug: string | null; data: Record<string, unknown> }
  >();
  try {
    const edits = (await prisma.coworkingEdit.findMany({
      select: { coworkingSlug: true, customSlug: true, data: true } as any,
    })) as any[];
    for (const e of edits) {
      editsBySlug.set(e.coworkingSlug, {
        customSlug: e.customSlug ?? null,
        data: (e.data as Record<string, unknown>) ?? {},
      });
    }
  } catch {
    // edit tabulka nemusí existovat / DB nedostupná
  }

  const coworkingPages = coworkingsData.flatMap((cw) => {
    const edit = editsBySlug.get(cw.slug);
    const merged: Record<string, unknown> = edit ? { ...cw, ...edit.data } : { ...cw };
    if (merged.deleted) return [];
    if (merged.isActive === false) return [];
    const publicSlug = edit?.customSlug ?? cw.slug;
    return [
      {
        url: `${baseUrl}/coworking/${publicSlug}`,
        lastModified: new Date(),
        changeFrequency: 'weekly' as const,
        priority: 0.8,
      },
    ];
  });

  return [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${baseUrl}/coworkingy`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/udalosti`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/marketplace`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/ceniky`,
      lastModified: new Date(),
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${baseUrl}/mapa`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.6,
    },
    ...coworkingPages,
  ];
}
