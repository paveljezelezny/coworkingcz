// Veřejný katalog na serveru: statická data + přepisy z DB, bez skrytých
// a smazaných záznamů. Jedno místo, ze kterého bere katalog, stránky měst
// a krajů, přehled cen, sitemap i "další coworkingy" na detailu. Dřív si
// tohle každá stránka skládala po svém a sitemap s katalogem se rozcházely.
//
// Pravidlo projektu: nic se nedopočítává ani nehádá. Všechny souhrny níž
// (počty, cenová rozpětí, seznamy podle vybavení) jsou jen přepočet polí,
// která coworkingy skutečně mají, a vždy říkají, z kolika záznamů vycházejí.

import { unstable_cache } from 'next/cache';
import { coworkingsData } from '@/lib/data/coworkings';
import { prisma } from '@/lib/prisma';
import type { CoworkingSpace } from '@/lib/types';
import { CATALOG_UPDATED, noLongDash } from '@/lib/site';
import { type Country, countryOf } from '@/lib/country';

export interface CatalogEntry {
  /** Interní slug ze statických dat (váže se na něj vlastnictví). */
  slug: string;
  /** Veřejný slug: customSlug vlastníka, jinak interní. Z něj se staví odkazy. */
  publicSlug: string;
  /** Statická data se shallow-mergnutým přepisem z DB. */
  cw: CoworkingSpace;
  /** Datum poslední změny (ISO den): úprava v DB, jinak datum statických dat. */
  updated: string;
}

interface OverridesResult {
  overrides: Record<string, Record<string, unknown>>;
  publicSlugs: Record<string, string>;
  updatedAt: Record<string, string>;
}

/**
 * Přepisy z DB. Fotky uložené jako base64 data: URI se zahazují hned při
 * načtení (stovky kB na kus), aby se nevláčely do renderu ani do cache.
 */
async function loadOverrides(): Promise<OverridesResult> {
  const overrides: Record<string, Record<string, unknown>> = {};
  const publicSlugs: Record<string, string> = {};
  const updatedAt: Record<string, string> = {};
  try {
    const edits = await prisma.coworkingEdit.findMany({
      select: { coworkingSlug: true, customSlug: true, data: true, updatedAt: true },
    });
    for (const edit of edits) {
      const data = { ...(edit.data as Record<string, unknown>) };
      if (Array.isArray(data.photos)) {
        const photos = (data.photos as Array<{ url?: unknown }>).filter(
          // Jen objekty s textovým url: jediné null v poli by jinak shodilo celý katalog.
          (p) => !!p && typeof p === 'object' && typeof p.url === 'string' && !p.url.startsWith('data:')
        );
        if (photos.length > 0) {
          data.photos = photos;
        } else {
          // Prázdné pole by přebilo statická data - smazat klíč, ať platí fallback
          delete data.photos;
        }
      }
      overrides[edit.coworkingSlug] = noLongDash(data);
      if (edit.customSlug) publicSlugs[edit.coworkingSlug] = edit.customSlug;
      updatedAt[edit.coworkingSlug] = edit.updatedAt.toISOString().slice(0, 10);
    }
  } catch (dbError) {
    // DB nedostupná - katalog jede ze statických dat, ale ať to není tiché
    console.error('[catalog] overrides unavailable:', dbError);
  }
  return { overrides, publicSlugs, updatedAt };
}

/**
 * Jediný dotaz do DB na celý katalog. Drží se 60 s v cache pod tagem
 * 'coworking-edits'; editace ho může zneplatnit přes revalidateTag.
 */
const fetchOverrides = unstable_cache(loadOverrides, ['catalog-overrides-v2'], {
  revalidate: 60,
  tags: ['coworking-edits'],
});

/** Všechny veřejně viditelné coworkingy. */
export async function loadCatalog(): Promise<CatalogEntry[]> {
  const { overrides, publicSlugs, updatedAt } = await fetchOverrides();
  return coworkingsData
    .map((base) => {
      const cw = { ...base, ...(overrides[base.slug] ?? {}) } as unknown as CoworkingSpace;
      const edited = updatedAt[base.slug];
      return {
        // Interní slug drží statická data, přepis z DB ho přebít nesmí.
        slug: base.slug,
        publicSlug: publicSlugs[base.slug] ?? base.slug,
        cw,
        updated: edited && edited > CATALOG_UPDATED ? edited : CATALOG_UPDATED,
      };
    })
    .filter(({ cw }) => {
      const c = cw as unknown as Record<string, unknown>;
      return !c.deleted && c.isActive !== false && typeof cw.name === 'string' && cw.name.trim() !== '';
    });
}

// ─── Lokality (města a kraje) ────────────────────────────────────────────────

/** Od kolika prostor má lokalita vlastní stránku. Pod tím by byla tenká. */
export const LOCATION_MIN_COUNT = 3;

export interface CatalogLocation {
  kind: 'city' | 'region';
  /** Země lokality. Rozcestníky nemíchají česká a slovenská místa. */
  country: Country;
  /** Název tak, jak je v datech: "Praha", "Moravskoslezský kraj". */
  name: string;
  slug: string;
  count: number;
  /** Má vlastní stránku /coworkingy/[slug]? */
  hasPage: boolean;
}

export function slugifyLocation(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** "Praha · Karlín" -> "Praha" */
export function plainCity(city: unknown): string {
  return typeof city === 'string' ? city.split('·')[0].trim() : '';
}

/**
 * 6. pád s předložkou. Jen pro lokality, které známe; u ostatních se použije
 * neutrální opis, protože strojové skloňování českých měst dopadá špatně.
 */
const LOCATIVE: Record<string, string> = {
  Praha: 'v Praze',
  Brno: 'v Brně',
  Ostrava: 'v Ostravě',
  Olomouc: 'v Olomouci',
  Plzeň: 'v Plzni',
  'České Budějovice': 'v Českých Budějovicích',
  Liberec: 'v Liberci',
  'Hradec Králové': 'v Hradci Králové',
  Pardubice: 'v Pardubicích',
  Zlín: 've Zlíně',
  Jihlava: 'v Jihlavě',
  'Moravskoslezský kraj': 'v Moravskoslezském kraji',
  'Jihomoravský kraj': 'v Jihomoravském kraji',
  'Olomoucký kraj': 'v Olomouckém kraji',
  'Ústecký kraj': 'v Ústeckém kraji',
  'Středočeský kraj': 've Středočeském kraji',
  'Plzeňský kraj': 'v Plzeňském kraji',
  'Jihočeský kraj': 'v Jihočeském kraji',
  'Pardubický kraj': 'v Pardubickém kraji',
  'Zlínský kraj': 've Zlínském kraji',
  'Kraj Vysočina': 'v Kraji Vysočina',
  'Karlovarský kraj': 'v Karlovarském kraji',
  'Královéhradecký kraj': 'v Královéhradeckém kraji',
  'Liberecký kraj': 'v Libereckém kraji',
  // Slovensko: města ve slovenském tvaru, kraje v českém (Nitranský, Trenčínský)
  Bratislava: 'v Bratislavě',
  Košice: 'v Košicích',
  Žilina: 'v Žilině',
  'Banská Bystrica': 'v Banské Bystrici',
  Nitra: 'v Nitře',
  Prešov: 'v Prešově',
  Trnava: 'v Trnavě',
  Trenčín: 'v Trenčíně',
  Martin: 'v Martině',
  Poprad: 'v Popradu',
  'Bratislavský kraj': 'v Bratislavském kraji',
  'Trnavský kraj': 'v Trnavském kraji',
  'Trenčínský kraj': 'v Trenčínském kraji',
  'Nitranský kraj': 'v Nitranském kraji',
  'Žilinský kraj': 'v Žilinském kraji',
  'Banskobystrický kraj': 'v Banskobystrickém kraji',
  'Prešovský kraj': 'v Prešovském kraji',
  'Košický kraj': 'v Košickém kraji',
};

/** Nadpis stránky lokality: "Coworking Praha", "Coworkingy v Moravskoslezském kraji". */
export function locationHeadline(loc: Pick<CatalogLocation, 'kind' | 'name'>): string {
  return loc.kind === 'city' ? `Coworking ${loc.name}` : `Coworkingy ${locative(loc)}`;
}

export function locative(loc: Pick<CatalogLocation, 'kind' | 'name'>): string {
  return LOCATIVE[loc.name] ?? (loc.kind === 'city' ? `ve městě ${loc.name}` : `v regionu ${loc.name}`);
}

/**
 * Města a kraje s počty. Vlastní stránku má lokalita s aspoň
 * LOCATION_MIN_COUNT prostory. Kraj navíc jen tehdy, když jeho seznam není
 * totožný se seznamem jednoho města (Praha, Jihomoravský = Brno...), jinak
 * by vznikly dvě stránky se stejným obsahem.
 */
export function getLocations(entries: CatalogEntry[]): CatalogLocation[] {
  const cities = new Map<string, number>();
  const regions = new Map<string, Map<string, number>>();
  const countryOfPlace = new Map<string, Country>();
  for (const { cw } of entries) {
    const city = plainCity(cw.city);
    if (!city) continue;
    countryOfPlace.set(city, countryOf(cw));
    if (cw.region) countryOfPlace.set(cw.region.trim(), countryOf(cw));
    cities.set(city, (cities.get(city) ?? 0) + 1);
    const region = (cw.region || '').trim();
    if (!region) continue;
    if (!regions.has(region)) regions.set(region, new Map());
    const inRegion = regions.get(region)!;
    inRegion.set(city, (inRegion.get(city) ?? 0) + 1);
  }

  const out: CatalogLocation[] = [];
  const citySlugs = new Set<string>();
  for (const [name, count] of Array.from(cities)) {
    const slug = slugifyLocation(name);
    citySlugs.add(slug);
    out.push({ kind: 'city', country: countryOfPlace.get(name) ?? 'CZ', name, slug, count, hasPage: count >= LOCATION_MIN_COUNT });
  }
  for (const [name, inRegion] of Array.from(regions)) {
    const count = Array.from(inRegion.values()).reduce((a, b) => a + b, 0);
    const slug = slugifyLocation(name);
    const sameAsOneCity = inRegion.size === 1;
    out.push({
      kind: 'region',
      country: countryOfPlace.get(name) ?? 'CZ',
      name,
      slug,
      count,
      hasPage: count >= LOCATION_MIN_COUNT && !sameAsOneCity && !citySlugs.has(slug),
    });
  }
  return out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'cs'));
}

export function entriesInLocation(entries: CatalogEntry[], loc: CatalogLocation): CatalogEntry[] {
  return entries.filter(({ cw }) =>
    loc.kind === 'city' ? plainCity(cw.city) === loc.name : (cw.region || '').trim() === loc.name
  );
}

/** Odkaz na město: vlastní stránka, jinak katalog s filtrem. */
export function cityHref(locations: CatalogLocation[], city: string): string {
  const name = plainCity(city);
  const loc = locations.find((l) => l.kind === 'city' && l.name === name);
  return loc?.hasPage ? `/coworkingy/${loc.slug}` : `/coworkingy?city=${encodeURIComponent(name)}`;
}

// ─── Ceny ────────────────────────────────────────────────────────────────────

export type PriceKey = 'hourly' | 'dayPass' | 'openSpace' | 'fixDesk' | 'office';

export const PRICE_LABEL: Record<PriceKey, { name: string; unit: string }> = {
  hourly: { name: 'Hodinový vstup', unit: 'Kč za hodinu' },
  dayPass: { name: 'Day pass (jednodenní vstup)', unit: 'Kč za den' },
  openSpace: { name: 'Členství v open space', unit: 'Kč za měsíc' },
  fixDesk: { name: 'Fix desk (vlastní stůl)', unit: 'Kč za měsíc' },
  office: { name: 'Uzavřená kancelář', unit: 'Kč za měsíc' },
};

export function priceOf(cw: CoworkingSpace, key: PriceKey): number | null {
  const p = cw.prices?.[key];
  return p && typeof p.from === 'number' && p.from > 0 ? p.from : null;
}

export function hasPublishedPrice(cw: CoworkingSpace): boolean {
  return (Object.keys(PRICE_LABEL) as PriceKey[]).some((k) => priceOf(cw, k) != null);
}

export interface PriceStat {
  key: PriceKey;
  /** Kolik prostor tuhle cenu zveřejňuje. */
  n: number;
  min: number;
  median: number;
  max: number;
  cheapest: CatalogEntry;
}

/** Souhrn zveřejněných cen "od". Vrací jen druhy cen, které někdo uvádí. */
export function priceStats(entries: CatalogEntry[]): PriceStat[] {
  const out: PriceStat[] = [];
  for (const key of Object.keys(PRICE_LABEL) as PriceKey[]) {
    const priced = entries
      .map((e) => ({ e, v: priceOf(e.cw, key) }))
      .filter((x): x is { e: CatalogEntry; v: number } => x.v != null)
      .sort((a, b) => a.v - b.v);
    if (priced.length === 0) continue;
    const mid = Math.floor(priced.length / 2);
    const median = priced.length % 2 === 1 ? priced[mid].v : Math.round((priced[mid - 1].v + priced[mid].v) / 2);
    out.push({
      key,
      n: priced.length,
      min: priced[0].v,
      median,
      max: priced[priced.length - 1].v,
      cheapest: priced[0].e,
    });
  }
  return out;
}

export function formatCzk(n: number): string {
  // Pevná mezera mezi tisíci, ať se cena nezalomí.
  return `${new Intl.NumberFormat('cs-CZ').format(n).replace(/\s/g, ' ')} Kč`;
}

export function pluralCoworking(n: number): string {
  if (n === 1) return 'coworking';
  if (n >= 2 && n <= 4) return 'coworkingy';
  return 'coworkingů';
}

/** Nejnovější datum změny v sadě záznamů. */
export function latestUpdate(entries: CatalogEntry[]): string {
  return entries.reduce((max, e) => (e.updated > max ? e.updated : max), CATALOG_UPDATED);
}

/** Výčet jmen do věty: prvních `limit`, zbytek jako počet. */
export function nameList(entries: CatalogEntry[], limit = 12): string {
  const names = entries.slice(0, limit).map((e) => e.cw.name);
  const rest = entries.length - names.length;
  if (rest > 0) return `${names.join(', ')} a ${rest} dalších`;
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} a ${names[names.length - 1]}`;
}
