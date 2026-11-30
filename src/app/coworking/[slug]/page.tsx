import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { coworkingsData } from '@/lib/data/coworkings';
import { OPERATOR_OWNED_SLUGS } from '@/lib/operator';
import { countryOf, currencyOf } from '@/lib/country';
import { prisma } from '@/lib/prisma';
import { AMENITY_LABELS } from '@/lib/types';
import { cityHref, getLocations, loadCatalog, plainCity, type CatalogEntry } from '@/lib/catalog';
import { breadcrumbJsonLd } from '@/lib/catalog-faq';
import { OG_IMAGE, SITE_NAME, SITE_URL, jsonLdHtml, noLongDash } from '@/lib/site';
import { PDCoworkingDetail, type PDDetailCoworking } from '@/components/paper-diary/PDCoworkingDetail';

// ISR místo force-dynamic: detaily jsou hlavní SEO plocha, nemá smysl je renderovat
// při každém requestu. DB overrides se propíšou nejpozději za 5 minut a editace
// vlastníka navíc volá revalidatePath (api/coworkings/[slug]/edit/route.ts), takže
// se projeví okamžitě.
export const revalidate = 300;

// Náhradní OG obrázek pro prostory bez vlastní fotky: náš vlastní náhled,
// stejný jako na zbytku webu. Vlastní openGraph na detailu nahrazuje celý
// objekt z layoutu, takže bez fallbacku by většina coworkingů přišla při
// sdílení o náhled úplně.
const OG_FALLBACK_IMAGE = OG_IMAGE;

interface CoworkingDetailPageProps {
  params: { slug: string };
}

export async function generateStaticParams() {
  // Zavřené provozy se nepředgenerovávají: stránka je stejně notFound()uje,
  // takže by se při buildu vyráběly stránky, které hned vrací 404.
  return coworkingsData
    .filter((coworking) => coworking.isActive !== false)
    .map((coworking) => ({ slug: coworking.slug }));
}

/**
 * Resolve a URL slug to the internal coworkingSlug.
 * Returns null if neither original nor custom slug matches.
 * Returns { internalSlug, redirectTo } if a redirect is needed.
 * Also carries the CoworkingEdit overrides (single DB query for slug + data).
 * Wrapped in React cache() so generateMetadata + page share one resolution.
 */
const resolvePublicSlug = cache(async (urlSlug: string): Promise<{
  internalSlug: string;
  effectiveSlug: string;
  redirectTo?: string;
  overrides: Record<string, any> | null;
} | null> => {
  // 1. Direct original slug
  const staticMatch = coworkingsData.find((c) => c.slug === urlSlug);
  if (staticMatch) {
    try {
      const edit = (await prisma.coworkingEdit.findUnique({
        where: { coworkingSlug: urlSlug },
        select: { coworkingSlug: true, customSlug: true, data: true } as any,
      })) as any;
      const overrides = (edit?.data as Record<string, any>) ?? null;
      if (edit?.customSlug && edit.customSlug !== urlSlug) {
        return { internalSlug: urlSlug, effectiveSlug: edit.customSlug, redirectTo: edit.customSlug, overrides };
      }
      return { internalSlug: urlSlug, effectiveSlug: urlSlug, overrides };
    } catch {}
    return { internalSlug: urlSlug, effectiveSlug: urlSlug, overrides: null };
  }

  // 2. customSlug match
  try {
    const byCustom = (await prisma.coworkingEdit.findFirst({
      where: { customSlug: urlSlug } as any,
      select: { coworkingSlug: true, customSlug: true, data: true } as any,
    })) as any;
    if (byCustom) {
      return {
        internalSlug: byCustom.coworkingSlug,
        effectiveSlug: urlSlug,
        overrides: (byCustom.data as Record<string, any>) ?? null,
      };
    }
  } catch {}

  // 3. SlugRedirect table
  try {
    const redir = (await prisma.$queryRawUnsafe(
      `SELECT "toSlug" FROM "SlugRedirect" WHERE "fromSlug" = $1 LIMIT 1`,
      urlSlug
    )) as { toSlug: string }[];
    if (redir.length > 0) {
      return { internalSlug: urlSlug, effectiveSlug: redir[0].toSlug, redirectTo: redir[0].toSlug, overrides: null };
    }
  } catch {}

  return null;
});

function mergeWithOverrides(internalSlug: string, overrides: Record<string, any> | null): any | null {
  const base = coworkingsData.find((cw) => cw.slug === internalSlug);
  if (!base) return null;
  if (!overrides || Object.keys(overrides).length === 0) return base;

  const clean = { ...overrides };
  // Admin editor ukládá fotky jako base64 data: URI (~stovky kB/kus) - do HTML
  // detailu nepatří, jinak stránka naroste o megabajty. Stejný filtr má
  // veřejný list (api/coworkings/route.ts).
  if (Array.isArray(clean.photos)) {
    const rawPhotos = clean.photos as Array<{ url?: unknown }>;
    const photos = rawPhotos.filter(
      (p) => !(typeof p?.url === 'string' && p.url.startsWith('data:'))
    );
    if (photos.length > 0 || rawPhotos.length === 0) {
      // Prázdné pole v override znamená "vlastník fotky smazal" - respektujeme ho,
      // statické fotky se vracet nesmí.
      clean.photos = photos;
    } else {
      // Zbyly jen base64 data: URI, které do HTML nepatří - ať platí statický fallback
      delete clean.photos;
    }
  }

  return { ...base, ...noLongDash(clean) };
}

/** První použitelná fotka. data: URI už jsou odfiltrované v mergeWithOverrides. */
function firstPhotoUrl(merged: any): string | null {
  const photos: Array<{ url?: unknown; isPrimary?: boolean }> = Array.isArray(merged.photos) ? merged.photos : [];
  const primary = photos.find((p) => p.isPrimary) ?? photos[0];
  return typeof primary?.url === 'string' && primary.url ? primary.url : null;
}

const SCHEMA_DAY: Record<string, string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday',
  fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
};

/**
 * JSON-LD LocalBusiness pro detail coworkingu.
 * Plní jen pole, která v datech skutečně jsou - nic se nedopočítává ani nehádá.
 * Otevírací doba jde do schematu jen ve tvaru HH:MM-HH:MM, texty typu
 * "Dle domluvy" se přeskakují. priceRange vědomě neuvádíme - ceny jsou
 * v různých jednotkách (hodina/den/měsíc) a část jich je jen "na vyžádání".
 */
function buildLocalBusinessLd(merged: any, effectiveSlug: string): Record<string, any> {
  const url = `${SITE_URL}/coworking/${effectiveSlug}`;
  const ld: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': `${url}#localbusiness`,
    name: merged.name,
    url,
  };

  const description: string = (merged.shortDescription || merged.description || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (description) ld.description = description;

  const image = firstPhotoUrl(merged);
  if (image) ld.image = image.startsWith('/') ? `${SITE_URL}${image}` : image;

  if (merged.phone) ld.telephone = merged.phone;
  if (merged.email) ld.email = merged.email;
  if (merged.website) {
    ld.sameAs = [merged.website.startsWith('http') ? merged.website : `https://${merged.website}`];
  }

  const address: Record<string, string> = { '@type': 'PostalAddress', addressCountry: countryOf(merged) };
  if (merged.address) address.streetAddress = merged.address;
  const locality = plainCity(merged.city);
  if (locality) address.addressLocality = locality;
  if (merged.zipCode) address.postalCode = merged.zipCode;
  ld.address = address;

  // Souřadnice drží CoworkingSpace v latitude/longitude. Dnes jsou u všech
  // záznamů null (geokódování zatím neběží), takže se geo blok vynechá.
  if (merged.latitude != null && merged.longitude != null) {
    ld.geo = {
      '@type': 'GeoCoordinates',
      latitude: merged.latitude,
      longitude: merged.longitude,
    };
  }

  const hours = merged.openingHours as Record<string, string> | undefined;
  if (hours) {
    const spec = Object.entries(SCHEMA_DAY)
      .map(([key, dayOfWeek]) => {
        const match = /^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/.exec(String(hours[key] ?? '').trim());
        if (!match) return null;
        return {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek,
          opens: match[1],
          closes: match[2],
        };
      })
      .filter(Boolean);
    if (spec.length > 0) ld.openingHoursSpecification = spec;
  }

  // Vybavení: jen klíče, které má prostor v datech a které umíme pojmenovat.
  const amenities: string[] = Array.isArray(merged.amenities) ? merged.amenities : [];
  const features = amenities
    .filter((a) => typeof AMENITY_LABELS[a] === 'string')
    .map((a) => ({ '@type': 'LocationFeatureSpecification', name: AMENITY_LABELS[a], value: true }));
  if (features.length > 0) ld.amenityFeature = features;

  if (typeof merged.capacity === 'number' && merged.capacity > 0) {
    ld.maximumAttendeeCapacity = merged.capacity;
  }

  // Ceny jen tam, kde je provozovatel zveřejňuje. Jsou to ceny "od", proto
  // minPrice, a u DPH nic netvrdíme, protože ji provozovatelé uvádějí různě.
  const OFFERS: Array<[string, string, string]> = [
    ['hourly', 'Hodinový vstup', 'HUR'],
    ['dayPass', 'Day pass (jednodenní vstup)', 'DAY'],
    ['openSpace', 'Členství v open space', 'MON'],
    ['fixDesk', 'Fix desk (vlastní stůl)', 'MON'],
    ['office', 'Uzavřená kancelář', 'MON'],
  ];
  const offers = OFFERS.flatMap(([key, name, unitCode]) => {
    const from = merged.prices?.[key]?.from;
    if (typeof from !== 'number' || from <= 0) return [];
    return [{
      '@type': 'Offer',
      name,
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        minPrice: from,
        priceCurrency: currencyOf(countryOf(merged)),
        unitCode,
      },
    }];
  });
  if (offers.length > 0) ld.makesOffer = offers;

  return ld;
}

/** Další prostory ve stejném městě, případně kraji. Pořadí je stálé (abecední), ne náhodné. */
function relatedEntries(all: CatalogEntry[], internalSlug: string, merged: any): { label: string; items: CatalogEntry[] } {
  const city = plainCity(merged.city);
  const others = all.filter((e) => e.slug !== internalSlug);
  const byName = (a: CatalogEntry, b: CatalogEntry) => a.cw.name.localeCompare(b.cw.name, 'cs');
  const inCity = others.filter((e) => plainCity(e.cw.city) === city).sort(byName);
  if (inCity.length >= 2) {
    // Rotace podle pozice v abecedě, ať nedostává odkazy pořád stejných šest prostor.
    const start = inCity.findIndex((e) => e.cw.name.localeCompare(merged.name, 'cs') > 0);
    const rotated = start > 0 ? [...inCity.slice(start), ...inCity.slice(0, start)] : inCity;
    return { label: city, items: rotated.slice(0, 6) };
  }
  const region = (merged.region || '').trim();
  const inRegion = others.filter((e) => (e.cw.region || '').trim() === region).sort(byName);
  return { label: region, items: inRegion.slice(0, 6) };
}

export async function generateMetadata({ params }: CoworkingDetailPageProps): Promise<Metadata> {
  const resolved = await resolvePublicSlug(params.slug);
  if (!resolved || resolved.redirectTo) return {};

  const merged = mergeWithOverrides(resolved.internalSlug, resolved.overrides);
  if (!merged || merged.deleted || merged.isActive === false) return {};

  const rawDescription: string = (merged.description || merged.shortDescription || '')
    .replace(/\s+/g, ' ')
    .trim();
  const description = rawDescription
    ? (rawDescription.length > 155 ? `${rawDescription.slice(0, 152).trimEnd()}…` : rawDescription)
    : `Coworking ${merged.name}, ${[merged.address, merged.city].filter(Boolean).join(', ')}. Vybavení, kontakt a ceník, pokud ho provozovatel zveřejňuje.`;

  // Vlastní Open Graph - bez něj se dědí z root layoutu, takže sdílení detailu
  // vedlo na homepage i s jejím titulkem.
  const path = `/coworking/${resolved.effectiveSlug}`;
  const socialTitle = `${merged.name} - coworking ${merged.city}`;
  const image = firstPhotoUrl(merged);
  // Vlastní fotka, jinak stejný náhled jako na zbytku webu - prázdné images
  // by u 2/3 detailů znamenalo sdílení bez obrázku.
  const ogImage = image ? { url: image, alt: merged.name } : OG_FALLBACK_IMAGE;

  return {
    title: `${merged.name} - coworking ${merged.city} | COWORKINGS.cz`,
    description,
    alternates: {
      canonical: path,
    },
    openGraph: {
      type: 'website',
      locale: 'cs_CZ',
      siteName: SITE_NAME,
      url: path,
      title: socialTitle,
      description,
      images: [ogImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description,
      images: [ogImage.url],
    },
  };
}

export default async function CoworkingDetailPage({ params }: CoworkingDetailPageProps) {
  const resolved = await resolvePublicSlug(params.slug);
  if (!resolved) notFound();
  if (resolved.redirectTo) permanentRedirect(`/coworking/${resolved.redirectTo}`);

  const merged = mergeWithOverrides(resolved.internalSlug, resolved.overrides);
  if (!merged) notFound();

  if (merged.deleted) notFound();
  if (merged.isActive === false) notFound();

  const cw: PDDetailCoworking = {
    name: merged.name,
    slug: merged.slug,
    city: merged.city,
    address: merged.address ?? null,
    zipCode: merged.zipCode ?? null,
    phone: merged.phone ?? null,
    email: merged.email ?? null,
    website: merged.website ?? null,
    shortDescription: merged.shortDescription ?? null,
    description: merged.description ?? null,
    accessWarning: merged.accessWarning ?? null,
    isVerified: !!merged.isVerified,
    isFeatured: !!merged.isFeatured,
    capacity: merged.capacity ?? null,
    areaM2: merged.areaM2 ?? null,
    amenities: merged.amenities ?? [],
    photos: merged.photos ?? [],
    prices: merged.prices ?? undefined,
    openingHours: merged.openingHours ?? undefined,
    location: merged.location ?? undefined,
    operatorOwned: OPERATOR_OWNED_SLUGS.includes(resolved.internalSlug),
    country: countryOf(merged),
  };

  const all = await loadCatalog();
  const locations = getLocations(all);
  const cityName = plainCity(merged.city);
  const cityLink = cityHref(locations, merged.city);
  const cityHasPage = !cityLink.includes('?');
  const related = relatedEntries(all, resolved.internalSlug, merged);

  cw.publicSlug = resolved.effectiveSlug;
  cw.cityHref = cityLink;
  cw.tariffs = Array.isArray(merged.tariffs) ? merged.tariffs : [];
  cw.services = typeof merged.services === 'string' ? merged.services : null;
  cw.relatedLabel = related.label;
  cw.related = related.items.map((e) => ({
    name: e.cw.name,
    href: `/coworking/${e.publicSlug}`,
    address: [e.cw.address, plainCity(e.cw.city)].filter(Boolean).join(', '),
  }));

  const ld = buildLocalBusinessLd(merged, resolved.effectiveSlug);
  const crumbs = breadcrumbJsonLd([
    { name: SITE_NAME, url: SITE_URL },
    { name: 'Coworkingy', url: `${SITE_URL}/coworkingy` },
    // Město jde do drobečků jen s vlastní stránkou; filtr v query stringu není kanonická adresa.
    ...(cityHasPage ? [{ name: cityName, url: `${SITE_URL}${cityLink}` }] : []),
    { name: merged.name, url: `${SITE_URL}/coworking/${resolved.effectiveSlug}` },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        // JSON-LD LocalBusiness. "<" escapujeme, protože texty jdou i z DB overrides.
        dangerouslySetInnerHTML={jsonLdHtml(ld)}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(crumbs)} />
      <PDCoworkingDetail cw={cw} />
    </>
  );
}
