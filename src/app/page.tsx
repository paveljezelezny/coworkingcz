import type { Metadata } from 'next';
import { SITE_NAME, joinFreeNote } from '@/lib/site';
import { LOCATION_MIN_COUNT, slugifyLocation } from '@/lib/catalog';
import { countryOf } from '@/lib/country';
import {
  getFeaturedCoworkings,
  coworkingsData,
} from '@/lib/data/coworkings';
import { prisma } from '@/lib/prisma';
import { PDHomePage, type PDHomeData } from '@/components/paper-diary/PDHomePage';
import { listingKindFromCategory, ageLabelFromDate } from '@/components/paper-diary/helpers';

// ISR: cache homepage 60s (rychlejší TTFB, i tak téměř real-time).
export const revalidate = 60;

// Počty v popisu jsou ze statických dat katalogu (aktivní prostory), ne odhad.
// Homepage je česká: počty i výběr jen z českých prostor, slovenské jsou v katalogu pod přepínačem.
const ACTIVE = coworkingsData.filter((cw) => cw.isActive !== false && countryOf(cw) === 'CZ');
const HOME_DESCRIPTION =
  `Katalog ${ACTIVE.length} coworkingů v ${new Set(ACTIVE.map((cw) => cw.city)).size} městech České republiky. ` +
  'Adresy, vybavení, kontakty a ceníky na jednom místě: Praha, Brno, Ostrava, Olomouc, Plzeň a další.';

export const metadata: Metadata = {
  title: `Coworkingy v Česku: katalog coworkingových prostor | ${SITE_NAME}`,
  description: HOME_DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    locale: 'cs_CZ',
    url: '/',
    siteName: SITE_NAME,
    title: 'Coworkingy v Česku: katalog coworkingových prostor',
    description: HOME_DESCRIPTION,
  },
};

interface HomeEvent {
  id: string;
  title: string;
  coworkingSlug: string;
  eventType: string | null;
  startDate: Date;
}

interface HomeListing {
  id: string;
  title: string;
  category: string;
  price: number | null;
  priceType: string | null;
  location: string | null;
  createdAt: Date;
  userName: string;
}

// ─── DB overrides (jen name/deleted/isActive) ────────────────────────────────

interface CoworkingOverride {
  name: string | null;
  deleted: boolean;
  isActive: boolean | null; // null = override neurčuje
}

async function fetchCoworkingOverrides(): Promise<Map<string, CoworkingOverride>> {
  const map = new Map<string, CoworkingOverride>();
  try {
    // Raw query jen na tři JSON klíče - netahat celé data JSONy (fotky apod.)
    // do paměti při každé ISR revalidaci.
    type Row = {
      coworkingSlug: string;
      name: string | null;
      deleted: string | null;
      isActive: string | null;
    };
    const rows = (await prisma.$queryRawUnsafe(
      `SELECT "coworkingSlug",
              data->>'name' AS "name",
              data->>'deleted' AS "deleted",
              data->>'isActive' AS "isActive"
       FROM "CoworkingEdit"`
    )) as Row[];
    for (const r of rows) {
      map.set(r.coworkingSlug, {
        name: r.name,
        deleted: r.deleted === 'true',
        isActive: r.isActive == null ? null : r.isActive === 'true',
      });
    }
  } catch {
    // edit table may not exist
  }
  return map;
}

// ─── Upcoming events ─────────────────────────────────────────────────────────

async function fetchUpcomingEvents(): Promise<HomeEvent[]> {
  try {
    return await prisma.event.findMany({
      where: { startDate: { gte: new Date() } },
      orderBy: { startDate: 'asc' },
      take: 6,
      select: {
        id: true, title: true, coworkingSlug: true,
        eventType: true, startDate: true,
      },
    });
  } catch {
    try {
      type RawEvent = {
        id: string; title: string; coworkingSlug: string;
        eventType: string | null; startDate: Date;
      };
      return (await prisma.$queryRawUnsafe(
        `SELECT id, title, "coworkingSlug", "eventType", "startDate"
         FROM "Event"
         WHERE "startDate" >= NOW()
         ORDER BY "startDate" ASC
         LIMIT 6`
      )) as RawEvent[];
    } catch {
      return [];
    }
  }
}

// ─── Marketplace ─────────────────────────────────────────────────────────────

async function fetchMarketplaceListings(): Promise<HomeListing[]> {
  try {
    const listings = await prisma.marketplaceListing.findMany({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: {
        id: true, title: true, category: true,
        price: true, priceType: true, location: true,
        createdAt: true,
        user: { select: { name: true } },
      },
    });
    return listings.map((l: typeof listings[number]): HomeListing => ({
      id: l.id, title: l.title, category: l.category,
      price: l.price, priceType: l.priceType, location: l.location,
      createdAt: l.createdAt, userName: l.user?.name ?? 'Anonymní',
    }));
  } catch {
    return [];
  }
}

// ─── Coworker count (pro statistický strip) ──────────────────────────────────

async function getCoworkerCount(): Promise<number> {
  try {
    const n = await prisma.coworkerProfile.count({
      where: { isPublic: true },
    });
    return n;
  } catch {
    return 0;
  }
}

// ─── Helper: budget label z marketplace listing ─────────────────────────────

function budgetLabel(l: HomeListing): string {
  if (l.price == null || l.price === 0) return 'Dohodou';
  const fmt = new Intl.NumberFormat('cs-CZ').format(l.price);
  if (l.priceType === 'hourly') return `${fmt} Kč/h`;
  if (l.priceType === 'monthly') return `${fmt} Kč/měs`;
  return `${fmt} Kč`;
}

// ─── Map featured coworking → PD shape ──────────────────────────────────────

const TONE_BY_CITY: Record<string, 'amber' | 'moss' | 'coral' | 'accent' | 'ink'> = {
  Praha: 'accent', Brno: 'moss', Ostrava: 'coral', Plzeň: 'amber',
  Olomouc: 'moss', Liberec: 'accent', 'České Budějovice': 'amber', 'Hradec Králové': 'moss',
  Pardubice: 'coral', Zlín: 'amber',
};

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function Home() {
  const [events, listings, overrides, coworkerCount] = await Promise.all([
    fetchUpcomingEvents(),
    fetchMarketplaceListings(),
    fetchCoworkingOverrides(),
    getCoworkerCount(),
  ]);

  // Smazané / zavřené (override deleted / isActive === false) na homepage nepatří
  const isVisible = (slug: string) => {
    const o = overrides.get(slug);
    return !o || (!o.deleted && o.isActive !== false);
  };

  const visibleCoworkings = coworkingsData.filter((cw) => isVisible(cw.slug) && countryOf(cw) === 'CZ');
  const featuredRaw = getFeaturedCoworkings().filter((cw) => isVisible(cw.slug) && countryOf(cw) === 'CZ').slice(0, 6);

  // Jako getCitiesWithCount, ale jen z viditelných coworkingů
  const cityCount: Record<string, number> = {};
  for (const cw of visibleCoworkings) {
    cityCount[cw.city] = (cityCount[cw.city] || 0) + 1;
  }
  const cities = Object.entries(cityCount)
    .map(([city, count]) => ({ city, count }))
    .sort((a, b) => b.count - a.count);

  // ── PD-tvarovaná data ─────────────────────────────────────
  const featured: PDHomeData['featured'] = featuredRaw.map((cw) => {
    const primaryPhoto = cw.photos?.find((p) => p.isPrimary)?.url ?? cw.photos?.[0]?.url ?? null;
    const fromHourly = cw.prices?.hourly?.from ?? null;
    const fromDay = cw.prices?.dayPass?.from ?? null;
    return {
      id: cw.id,
      name: overrides.get(cw.slug)?.name || cw.name,
      slug: cw.slug,
      city: cw.city ?? null,
      image: primaryPhoto,
      rating: typeof (cw as unknown as { rating?: number }).rating === 'number'
        ? (cw as unknown as { rating: number }).rating
        : null,
      pricePerHour: fromHourly,
      note: cw.shortDescription
        ? cw.shortDescription.replace(/\.$/, '').slice(0, 60)
        : (fromDay ? `den od ${fromDay} Kč` : null),
      verified: cw.isVerified ?? false,
      tone: TONE_BY_CITY[cw.city ?? ''] ?? 'ink',
    };
  });

  const slugToName = new Map(coworkingsData.map((cw) => [cw.slug, cw.name]));

  const pdEvents: PDHomeData['events'] = events.map((e) => ({
    id: e.id,
    title: e.title,
    startDate: e.startDate.toISOString(),
    eventType: e.eventType,
    coworkingName: overrides.get(e.coworkingSlug)?.name || slugToName.get(e.coworkingSlug) || e.coworkingSlug,
    coworkingSlug: e.coworkingSlug,
  }));

  const pdListings: PDHomeData['listings'] = listings.slice(0, 4).map((l) => {
    const k = listingKindFromCategory(l.category);
    return {
      id: l.id,
      title: l.title,
      categoryLabel: k.label,
      kind: k.kind,
      tone: k.tone,
      userName: l.userName,
      location: l.location,
      ageLabel: ageLabelFromDate(l.createdAt),
      budgetLabel: budgetLabel(l),
    };
  });

  const data: PDHomeData = {
    joinNote: joinFreeNote(),
    featured,
    events: pdEvents,
    listings: pdListings,
    cities: cities.map((c) => ({
      name: c.city,
      count: c.count,
      // Stejné pravidlo jako getLocations: vlastní stránku má město od tří prostor.
      href: c.count >= LOCATION_MIN_COUNT
        ? `/coworkingy/${slugifyLocation(c.city)}`
        : `/coworkingy?city=${encodeURIComponent(c.city)}`,
    })),
    stats: {
      coworkings: visibleCoworkings.length,
      cities: new Set(visibleCoworkings.map((cw) => cw.city)).size,
      coworkers: coworkerCount,
      events: events.length,
      listings: listings.length,
    },
  };

  return <PDHomePage data={data} />;
}
