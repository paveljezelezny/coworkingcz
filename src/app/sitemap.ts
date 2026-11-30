import { MetadataRoute } from 'next';
import { getLocations, latestUpdate, loadCatalog, entriesInLocation } from '@/lib/catalog';
import { CATALOG_UPDATED, SITE_URL, isPublicLaunch } from '@/lib/site';

// Sitemap se přegeneruje nejpozději za hodinu, ať zachytí úpravy v DB
// (změna veřejného slugu, skrytí prostoru) i bez nového nasazení.
export const revalidate = 3600;

// Datum poslední úpravy právních textů (viz effectiveDate na stránkách).
const LEGAL_UPDATED = '2026-11-03';

/**
 * Sitemap řízená stavem brány.
 *
 * Dokud je pozvánková brána zapnutá, všechny adresy katalogu přesměrují robota
 * na pre-landing, který je noindex. Posílat je v sitemapě by znamenalo nabízet
 * vyhledávačům stovky adres, které nic nevrací. Proto se do spuštění vypisují
 * jen stránky, které brána pouští (právní texty).
 *
 * Po otevření (DISABLE_INVITE_GATE=true a nové nasazení) se vypíše všechno:
 * katalog, města a kraje, přehled cen a detaily. lastmod je skutečné datum
 * změny dat, ne čas buildu.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const legal: MetadataRoute.Sitemap = ['/podminky', '/soukromi', '/cookies'].map((path) => ({
    url: `${SITE_URL}${path}`,
    lastModified: LEGAL_UPDATED,
    changeFrequency: 'yearly',
    priority: 0.2,
  }));

  if (!isPublicLaunch()) return legal;

  // loadCatalog už filtruje smazané a zavřené a zná veřejné slugy. Při
  // výpadku DB jede ze statických dat, takže sitemap nespadne.
  const entries = await loadCatalog();
  const catalogUpdated = latestUpdate(entries);
  const locations = getLocations(entries).filter((l) => l.hasPage);

  return [
    { url: SITE_URL, lastModified: catalogUpdated, changeFrequency: 'daily', priority: 1 },
    { url: `${SITE_URL}/coworkingy`, lastModified: catalogUpdated, changeFrequency: 'daily', priority: 0.9 },
    ...locations.map((l) => ({
      url: `${SITE_URL}/coworkingy/${l.slug}`,
      lastModified: latestUpdate(entriesInLocation(entries, l)),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    { url: `${SITE_URL}/coworkingy/ceny`, lastModified: catalogUpdated, changeFrequency: 'weekly', priority: 0.7 },
    ...entries.map((e) => ({
      url: `${SITE_URL}/coworking/${e.publicSlug}`,
      lastModified: e.updated,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    { url: `${SITE_URL}/mapa`, lastModified: catalogUpdated, changeFrequency: 'weekly', priority: 0.5 },
    { url: `${SITE_URL}/pro-coworkingy`, lastModified: CATALOG_UPDATED, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/ceniky`, lastModified: CATALOG_UPDATED, changeFrequency: 'monthly', priority: 0.4 },
    // Výpisy plněné uživateli. Obsah se dnes dotahuje až v prohlížeči, proto
    // nízká priorita a žádný lastmod, který bychom neuměli doložit.
    { url: `${SITE_URL}/udalosti`, changeFrequency: 'daily', priority: 0.4 },
    { url: `${SITE_URL}/marketplace`, changeFrequency: 'daily', priority: 0.3 },
    ...legal,
  ];
}
