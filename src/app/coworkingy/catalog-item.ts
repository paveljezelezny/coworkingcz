// Převod záznamu katalogu na data karty. Vlastní soubor, protože page.tsx
// smí exportovat jen to, co Next zná (default, metadata, revalidate...).

import type { CatalogEntry } from '@/lib/catalog';
import { countryOf } from '@/lib/country';
import type { CatalogItem } from './CatalogClient';

/** Záznam katalogu → jen fieldy, které karta renderuje nebo filtruje. */
export function toCatalogItem({ cw, slug, publicSlug }: CatalogEntry): CatalogItem {
  const photos = Array.isArray(cw.photos) ? cw.photos : [];
  return {
    id: cw.id,
    slug,
    publicSlug,
    name: cw.name,
    city: cw.city,
    country: countryOf(cw),
    address: cw.address || '',
    shortDescription: cw.shortDescription || '',
    photo: photos.find((p) => p.isPrimary)?.url ?? photos[0]?.url ?? null,
    amenities: cw.amenities || [],
    capacity: cw.capacity ?? null,
    fromHourly: cw.prices?.hourly?.from ?? null,
    fromDay: cw.prices?.dayPass?.from ?? null,
    fromMonth: cw.prices?.openSpace?.from ?? null,
    isVerified: cw.isVerified ?? false,
    isFeatured: cw.isFeatured ?? false,
  };
}
