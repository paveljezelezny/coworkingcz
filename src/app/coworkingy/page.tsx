// Katalog /coworkingy. Server komponenta: seznam se renderuje na serveru, aby
// ho roboti i uživatel bez JS viděli v HTML (dřív se celý tahal po hydrataci
// z /api/coworkings, které robots.txt zakazuje - stránka byla pro Google
// prázdná). Filtrování zůstává klientské v CatalogClient.

import type { Metadata } from 'next';
import { AMENITY_LABELS } from '@/lib/types';
import { getLocations, loadCatalog } from '@/lib/catalog';
import { itemListJsonLd } from '@/lib/catalog-faq';
import { OG_IMAGE, SITE_NAME, SITE_URL, jsonLdHtml } from '@/lib/site';
import { LocationLinks } from '@/components/seo/LocationLinks';
import { CatalogClient, type CatalogFilters, type CatalogItem } from './CatalogClient';
import { toCatalogItem } from './catalog-item';

const TITLE = 'Coworkingy v ČR: katalog coworkingových prostor podle města';
const DESCRIPTION =
  'Katalog coworkingů v České republice. Praha, Brno, Ostrava, Olomouc, Plzeň a další města. U každého prostoru adresa, vybavení, kontakt a ceník, pokud ho provozovatel zveřejňuje.';

export const metadata: Metadata = {
  title: `${TITLE} | ${SITE_NAME}`,
  description: DESCRIPTION,
  alternates: {
    // Filtry chodí v query stringu, kanonická je vždy čistá adresa katalogu
    canonical: '/coworkingy',
  },
  openGraph: {
    type: 'website',
    locale: 'cs_CZ',
    url: '/coworkingy',
    siteName: SITE_NAME,
    title: TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
};

// Horní hranice slideru day pass = "bez limitu" (musí sedět s DAY_MAX v CatalogClient)
const DAY_MAX = 1000;

/**
 * Výchozí filtry z URL (chipy na homepage, uložené odkazy). Hodnoty se
 * validují, ať odkaz s nesmyslem nevyrenderuje prázdný katalog.
 */
function parseFilters(searchParams: Record<string, string | string[] | undefined>): CatalogFilters {
  const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] ?? '' : v ?? '');

  const amenityParam = searchParams.amenity;
  const amenityList = Array.isArray(amenityParam) ? amenityParam : amenityParam ? [amenityParam] : [];
  // Jen známé klíče vybavení, ať ?amenity=cokoliv nevyrobí prázdný katalog
  const amenities = amenityList.filter((a) => typeof AMENITY_LABELS[a] === 'string');

  const dayMaxRaw = Number(one(searchParams.dayMax));
  const dayMax = Number.isFinite(dayMaxRaw) && dayMaxRaw >= 100 && dayMaxRaw < DAY_MAX ? dayMaxRaw : DAY_MAX;

  // ?zeme=sk otevře rovnou slovenskou část katalogu
  const country = one(searchParams.zeme).toLowerCase() === 'sk' ? 'SK' : 'CZ';
  return { q: one(searchParams.q), city: one(searchParams.city), amenities, dayMax, country };
}

interface CoworkingyPageProps {
  searchParams?: Record<string, string | string[] | undefined>;
}

export default async function CoworkingyPage({ searchParams }: CoworkingyPageProps) {
  const entries = await loadCatalog();

  const items: CatalogItem[] = entries
    .map(toCatalogItem)
    // featured první, stejně jako v klientském řazení
    .sort((a, b) => (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0));

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(itemListJsonLd('Coworkingy v České republice', entries, SITE_URL))}
      />
      <CatalogClient items={items} filters={parseFilters(searchParams ?? {})}>
        <LocationLinks locations={getLocations(entries)} />
      </CatalogClient>
    </>
  );
}
