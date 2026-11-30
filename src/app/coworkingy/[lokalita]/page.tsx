// Stránka města nebo kraje: /coworkingy/praha, /coworkingy/moravskoslezsky-kraj.
//
// Vzniká jen pro lokality s aspoň LOCATION_MIN_COUNT prostory (viz
// getLocations). Menší město nemá vlastní stránku, adresa přesměruje na katalog
// s filtrem, a kraj totožný s jedním městem taky ne, jinak by vznikly dvě
// stránky se stejným obsahem. Veškerý text se skládá z dat katalogu: počty,
// ceny a seznamy jsou přepočet toho, co coworkingy skutečně uvádějí.

import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { coworkingsData } from '@/lib/data/coworkings';
import {
  type CatalogEntry, type CatalogLocation,
  entriesInLocation, getLocations, hasPublishedPrice, latestUpdate, loadCatalog, locationHeadline, locative,
  plainCity, pluralCoworking,
} from '@/lib/catalog';
import { breadcrumbJsonLd, faqJsonLd, itemListJsonLd, locationFaq, priceSentence } from '@/lib/catalog-faq';
import { OG_IMAGE, SITE_NAME, SITE_URL, formatDateCs, jsonLdHtml } from '@/lib/site';
import { PD, PD_FONT_DISPLAY, PD_FONT_BODY, PD_FONT_HAND, PD_FONT_MONO } from '@/components/paper-diary/tokens';
import { NotebookPaper } from '@/components/paper-diary/primitives';
import { FaqBlock } from '@/components/seo/FaqBlock';
import { LocationLinks } from '@/components/seo/LocationLinks';
import { CatalogCard } from '../CatalogClient';
import { toCatalogItem } from '../catalog-item';

export const revalidate = 300;

interface Props {
  params: { lokalita: string };
}

/** Předgenerují se lokality známé ze statických dat; ostatní vzniknou na první návštěvu. */
export function generateStaticParams() {
  const entries: CatalogEntry[] = coworkingsData
    .filter((cw) => cw.isActive !== false)
    .map((cw) => ({ slug: cw.slug, publicSlug: cw.slug, cw, updated: '' }));
  return getLocations(entries)
    .filter((l) => l.hasPage)
    .map((l) => ({ lokalita: l.slug }));
}

async function resolve(slug: string): Promise<
  | { loc: CatalogLocation; entries: CatalogEntry[]; all: CatalogEntry[]; locations: CatalogLocation[] }
  | { redirectTo: string }
  | null
> {
  const all = await loadCatalog();
  const locations = getLocations(all);
  const loc = locations.find((l) => l.slug === slug && l.hasPage);
  if (loc) return { loc, entries: sortEntries(entriesInLocation(all, loc)), all, locations };
  // Město pod prahem (nebo kraj shodný s městem): katalog s filtrem, ne 404.
  const small = locations.find((l) => l.slug === slug);
  if (small?.kind === 'city') return { redirectTo: `/coworkingy?city=${encodeURIComponent(small.name)}` };
  if (small?.kind === 'region') {
    const city = locations.find((l) => l.kind === 'city' && l.hasPage && l.count === small.count &&
      all.some((e) => plainCity(e.cw.city) === l.name && (e.cw.region || '').trim() === small.name));
    return { redirectTo: city ? `/coworkingy/${city.slug}` : '/coworkingy' };
  }
  return null;
}

/** Nejdřív zvýrazněné, pak ty s ceníkem a fotkou, pak abecedně. Žádná náhoda. */
function sortEntries(entries: CatalogEntry[]): CatalogEntry[] {
  const score = (e: CatalogEntry) =>
    (e.cw.isFeatured ? 8 : 0) + (e.cw.isVerified ? 4 : 0) +
    (hasPublishedPrice(e.cw) ? 2 : 0) + ((e.cw.photos || []).length > 0 ? 1 : 0);
  return [...entries].sort((a, b) => score(b) - score(a) || a.cw.name.localeCompare(b.cw.name, 'cs'));
}

const headline = locationHeadline;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await resolve(params.lokalita);
  if (!r || 'redirectTo' in r) return {};
  const { loc, entries } = r;
  const where = locative(loc);
  const priced = entries.filter((e) => hasPublishedPrice(e.cw)).length;
  const title = `${headline(loc)}: ${entries.length} ${pluralCoworking(entries.length)}, adresy a ceny`;
  const description =
    `Přehled ${entries.length} coworkingů ${where}: adresy, vybavení, kontakty` +
    (priced > 0 ? ` a ceníky (zveřejňuje je ${priced} z nich)` : '') +
    `. ${entries.slice(0, 4).map((e) => e.cw.name).join(', ')}${entries.length > 4 ? ' a další' : ''}.`;
  const path = `/coworkingy/${loc.slug}`;
  return {
    title: `${title} | ${SITE_NAME}`,
    description,
    alternates: { canonical: path },
    openGraph: { type: 'website', locale: 'cs_CZ', siteName: SITE_NAME, url: path, title, description, images: [OG_IMAGE] },
  };
}

export default async function LocationPage({ params }: Props) {
  const r = await resolve(params.lokalita);
  if (!r) notFound();
  if ('redirectTo' in r) redirect(r.redirectTo);
  const { loc, entries, locations } = r;

  const where = locative(loc);
  const updated = latestUpdate(entries);
  const faq = locationFaq(loc, entries, updated);
  const prices = priceSentence(entries, where);
  const path = `/coworkingy/${loc.slug}`;

  // Kraj: rozpad po městech, ať je vidět, kde přesně prostory jsou.
  const cityCounts = new Map<string, number>();
  for (const e of entries) cityCounts.set(plainCity(e.cw.city), (cityCounts.get(plainCity(e.cw.city)) ?? 0) + 1);
  const cityBreakdown = Array.from(cityCounts.entries()).sort((a, b) => b[1] - a[1]);

  const crumbs = [
    { name: 'COWORKINGS.cz', url: SITE_URL },
    { name: 'Coworkingy', url: `${SITE_URL}/coworkingy` },
    { name: loc.name, url: `${SITE_URL}${path}` },
  ];

  return (
    <div style={{ maxWidth: 1440, margin: '0 auto', background: PD.paper, fontFamily: PD_FONT_BODY }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(breadcrumbJsonLd(crumbs))} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml(itemListJsonLd(`Coworkingy ${where}`, entries, SITE_URL))}
      />
      {faq.length > 0 && (
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(faqJsonLd(faq))} />
      )}

      <nav aria-label="Drobečková navigace" style={{ padding: '12px 24px', fontFamily: PD_FONT_MONO, fontSize: 11, color: PD.inkMuted, letterSpacing: 1, textTransform: 'uppercase', borderBottom: `1px dashed ${PD.rule}`, background: PD.paperLt }} className="md:!px-14">
        <Link href="/coworkingy" style={{ color: PD.inkMuted, textDecoration: 'none' }}>← coworkingy</Link>
        <span style={{ margin: '0 8px' }}>/</span>
        <span style={{ color: PD.ink }}>{loc.name}</span>
      </nav>

      <NotebookPaper style={{ padding: '32px 20px 50px' }}>
        <div className="md:!pl-24 md:!pr-14 md:!pt-10">
          <div style={{ fontFamily: PD_FONT_HAND, fontSize: 22, color: PD.margin, marginBottom: 4, transform: 'rotate(-1deg)', display: 'inline-block' }}>
            {loc.kind === 'city' ? 'město ↘' : 'kraj ↘'}
          </div>
          <h1 className="text-[40px] md:text-[64px]" style={{ fontFamily: PD_FONT_DISPLAY, letterSpacing: '-0.025em', lineHeight: 0.95, fontWeight: 500, margin: 0, color: PD.ink }}>
            {headline(loc)}
          </h1>
          <div style={{ maxWidth: 760, marginTop: 14 }}>
            <p style={{ fontSize: 16, lineHeight: 1.6, color: PD.inkSoft, margin: '0 0 10px' }}>
              V katalogu COWORKINGS.cz je {where} {entries.length} {pluralCoworking(entries.length)}
              {loc.kind === 'region' && cityBreakdown.length > 1
                ? ` v ${cityBreakdown.length} městech: ${cityBreakdown.map(([c, n]) => `${c} (${n})`).join(', ')}`
                : ''}
              . U každého najdete adresu, vybavení a kontakt.
            </p>
            {prices && (
              <p style={{ fontSize: 16, lineHeight: 1.6, color: PD.inkSoft, margin: '0 0 10px' }}>{prices}</p>
            )}
            <p style={{ fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.2, color: PD.inkMuted, textTransform: 'uppercase', margin: '14px 0 0' }}>
              Stav katalogu k {formatDateCs(updated)}
            </p>
          </div>

          <h2 style={{ fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.5, color: PD.inkMuted, textTransform: 'uppercase', fontWeight: 400, margin: '34px 0 14px' }}>
            - Všechny coworkingy {where}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" style={{ gap: 22 }}>
            {entries.map((e, i) => (
              <CatalogCard key={e.slug} item={toCatalogItem(e)} index={i} detailed />
            ))}
          </div>

          <p style={{ fontSize: 14, lineHeight: 1.6, color: PD.inkSoft, margin: '28px 0 0', maxWidth: 760 }}>
            Chybí tu coworking, nebo je u některého chyba? Provozovatel si profil může{' '}
            <Link href="/pro-coworkingy" style={{ color: PD.accent }}>převzít a doplnit sám</Link>.
            Prostory {where} si můžete projít i na <Link href="/mapa" style={{ color: PD.accent }}>mapě coworkingů</Link>.
          </p>

          <FaqBlock title={`Časté otázky: coworking ${where}`} faq={faq} />
          <LocationLinks locations={locations} currentSlug={loc.slug} country={loc.country} />
        </div>
      </NotebookPaper>
    </div>
  );
}
