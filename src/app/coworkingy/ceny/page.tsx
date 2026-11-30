// Kolik stojí coworking v Česku. Přehled spočítaný ze zveřejněných ceníků
// v katalogu: nic se neodhaduje, u každého čísla je vidět, z kolika prostor
// vychází. Tohle je obsah, který jinde není (vlastní data), a proto má smysl
// pro vyhledávače i pro AI odpovědi víc než obecný článek o coworkingu.

import type { Metadata } from 'next';
import Link from 'next/link';
import {
  type CatalogEntry, type PriceKey,
  PRICE_LABEL, cityHref, entriesInLocation, formatCzk, getLocations, hasPublishedPrice,
  latestUpdate, loadCatalog, locative, priceOf, priceStats,
} from '@/lib/catalog';
import { type Faq, breadcrumbJsonLd, faqJsonLd } from '@/lib/catalog-faq';
import { countryOf } from '@/lib/country';
import { OG_IMAGE, SITE_NAME, SITE_URL, formatDateCs, jsonLdHtml } from '@/lib/site';
import { PD, PD_FONT_DISPLAY, PD_FONT_BODY, PD_FONT_HAND, PD_FONT_MONO } from '@/components/paper-diary/tokens';
import { NotebookPaper } from '@/components/paper-diary/primitives';
import { FaqBlock } from '@/components/seo/FaqBlock';
import { LocationLinks } from '@/components/seo/LocationLinks';

export const revalidate = 300;

const TITLE = 'Kolik stojí coworking v Česku: ceny day passu a členství';
const PATH = '/coworkingy/ceny';

export async function generateMetadata(): Promise<Metadata> {
  // Jen české prostory: slovenské mají ceny v eurech a do korunových statistik nepatří.
  const entries = (await loadCatalog()).filter((e) => countryOf(e.cw) === 'CZ');
  const priced = entries.filter((e) => hasPublishedPrice(e.cw)).length;
  const day = priceStats(entries).find((s) => s.key === 'dayPass');
  const description =
    `Ceny coworkingů v ČR podle ${priced} zveřejněných ceníků z ${entries.length} prostor v katalogu.` +
    (day ? ` Day pass od ${formatCzk(day.min)}, medián ${formatCzk(day.median)}.` : '') +
    ' Rozpad podle měst a typu členství.';
  return {
    title: `${TITLE} | ${SITE_NAME}`,
    description,
    alternates: { canonical: PATH },
    openGraph: { type: 'article', locale: 'cs_CZ', siteName: SITE_NAME, url: PATH, title: TITLE, description, images: [OG_IMAGE] },
  };
}

const th: React.CSSProperties = {
  textAlign: 'left', padding: '8px 12px', fontFamily: PD_FONT_MONO, fontSize: 10, letterSpacing: 1,
  textTransform: 'uppercase', color: PD.inkMuted, fontWeight: 400, borderBottom: `1.5px solid ${PD.ink}`,
};
const td: React.CSSProperties = { padding: '9px 12px', fontSize: 14, color: PD.ink, borderBottom: `1px dotted ${PD.rule}`, verticalAlign: 'top' };
const h2: React.CSSProperties = {
  fontFamily: PD_FONT_DISPLAY, fontSize: 26, fontWeight: 500, letterSpacing: '-0.02em', color: PD.ink, margin: '40px 0 10px',
};
const para: React.CSSProperties = { fontSize: 16, lineHeight: 1.6, color: PD.inkSoft, margin: '0 0 12px', maxWidth: 760 };
const tableWrap: React.CSSProperties = { overflowX: 'auto', background: PD.paperWhite, border: `1px solid ${PD.rule}`, maxWidth: 900 };

function cheapestBy(entries: CatalogEntry[], key: PriceKey, limit: number) {
  return entries
    .map((e) => ({ e, v: priceOf(e.cw, key) }))
    .filter((x): x is { e: CatalogEntry; v: number } => x.v != null)
    .sort((a, b) => a.v - b.v || a.e.cw.name.localeCompare(b.e.cw.name, 'cs'))
    .slice(0, limit);
}

export default async function CenyPage() {
  // Jen české prostory: slovenské mají ceny v eurech a do korunových statistik nepatří.
  const entries = (await loadCatalog()).filter((e) => countryOf(e.cw) === 'CZ');
  const locations = getLocations(entries);
  const stats = priceStats(entries);
  const priced = entries.filter((e) => hasPublishedPrice(e.cw));
  const updated = latestUpdate(entries);
  const day = stats.find((s) => s.key === 'dayPass');
  const month = stats.find((s) => s.key === 'openSpace');
  const fix = stats.find((s) => s.key === 'fixDesk');
  const office = stats.find((s) => s.key === 'office');

  // Města s vlastní stránkou a aspoň dvěma zveřejněnými cenami day passu nebo členství.
  const cityRows = locations
    .filter((l) => l.kind === 'city' && l.hasPage)
    .map((l) => {
      const inCity = entriesInLocation(entries, l);
      const s = priceStats(inCity);
      return {
        loc: l,
        total: inCity.length,
        priced: inCity.filter((e) => hasPublishedPrice(e.cw)).length,
        day: s.find((x) => x.key === 'dayPass'),
        month: s.find((x) => x.key === 'openSpace'),
      };
    })
    .filter((r) => r.priced > 0);

  const cheapestDay = cheapestBy(entries, 'dayPass', 10);
  const cheapestMonth = cheapestBy(entries, 'openSpace', 10);

  const sample = `${priced.length} z ${entries.length} coworkingů v katalogu COWORKINGS.cz (stav k ${formatDateCs(updated)})`;

  const faq: Faq[] = [];
  if (day) {
    faq.push({
      q: 'Kolik stojí jednodenní vstup do coworkingu (day pass)?',
      a: `Day pass v českých coworkinzích stojí od ${formatCzk(day.min)} do ${formatCzk(day.max)}, medián je ${formatCzk(day.median)}. Vychází to z ${day.n} zveřejněných ceníků v katalogu COWORKINGS.cz ke dni ${formatDateCs(updated)}. Nejnižší cenu uvádí ${day.cheapest.cw.name} (${day.cheapest.cw.city}).`,
    });
  }
  if (month) {
    faq.push({
      q: 'Kolik stojí měsíční členství v coworkingu?',
      a: `Měsíční členství v open space (sdílený stůl bez vyhrazeného místa) stojí od ${formatCzk(month.min)} do ${formatCzk(month.max)}, medián je ${formatCzk(month.median)}. Údaj je z ${month.n} zveřejněných ceníků.` +
        (fix ? ` Vlastní stůl (fix desk) stojí od ${formatCzk(fix.min)} do ${formatCzk(fix.max)} měsíčně, medián ${formatCzk(fix.median)} (${fix.n} ceníků).` : ''),
    });
  }
  if (office) {
    faq.push({
      q: 'Kolik stojí uzavřená kancelář v coworkingu?',
      a: `Uzavřenou kancelář uvádí v ceníku ${office.n} coworkingů, cena začíná na ${formatCzk(office.min)} a nejvyšší uváděná cena "od" je ${formatCzk(office.max)} měsíčně. Cena kanceláře závisí hlavně na počtu míst, proto ji většina prostor sděluje až na vyžádání.`,
    });
  }
  faq.push(
    {
      q: 'Proč většina coworkingů nemá ceník na webu?',
      a: `Ceník v katalogu má ${priced.length} z ${entries.length} coworkingů. Zbylé buď cenu veřejně neuvádějí, nebo ji počítají individuálně podle délky závazku a počtu lidí. COWORKINGS.cz v takovém případě píše "cena na vyžádání" a žádnou částku neodhaduje.`,
    },
    {
      q: 'Jaký je rozdíl mezi day passem, open space a fix deskem?',
      a: 'Day pass je jednorázový vstup na jeden den bez závazku. Členství v open space je měsíční tarif, se kterým si sedáte na volné místo ve sdíleném prostoru. Fix desk je měsíční tarif s vlastním stolem, který na vás čeká a kde si můžete nechat věci. Uzavřená kancelář je samostatná místnost pro jednotlivce nebo tým.',
    },
    {
      q: 'Jsou ceny coworkingů s DPH, nebo bez?',
      a: 'Záleží na provozovateli. Katalog přebírá ceny tak, jak je coworkingy samy uvádějí, a část z nich je bez DPH. Konečnou cenu včetně daně si proto ověřte přímo v ceníku provozovatele, na který vede odkaz z detailu každého prostoru.',
    },
  );

  const crumbs = [
    { name: 'COWORKINGS.cz', url: SITE_URL },
    { name: 'Coworkingy', url: `${SITE_URL}/coworkingy` },
    { name: 'Ceny coworkingů', url: `${SITE_URL}${PATH}` },
  ];

  return (
    <div style={{ maxWidth: 1440, margin: '0 auto', background: PD.paper, fontFamily: PD_FONT_BODY }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(breadcrumbJsonLd(crumbs))} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(faqJsonLd(faq))} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLdHtml({
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: TITLE,
          dateModified: updated,
          inLanguage: 'cs-CZ',
          mainEntityOfPage: `${SITE_URL}${PATH}`,
          author: { '@id': `${SITE_URL}#organization` },
          publisher: { '@id': `${SITE_URL}#organization` },
        })}
      />

      <nav aria-label="Drobečková navigace" style={{ padding: '12px 24px', fontFamily: PD_FONT_MONO, fontSize: 11, color: PD.inkMuted, letterSpacing: 1, textTransform: 'uppercase', borderBottom: `1px dashed ${PD.rule}`, background: PD.paperLt }} className="md:!px-14">
        <Link href="/coworkingy" style={{ color: PD.inkMuted, textDecoration: 'none' }}>← coworkingy</Link>
        <span style={{ margin: '0 8px' }}>/</span>
        <span style={{ color: PD.ink }}>ceny</span>
      </nav>

      <NotebookPaper style={{ padding: '32px 20px 50px' }}>
        <article className="md:!pl-24 md:!pr-14 md:!pt-10">
          <div style={{ fontFamily: PD_FONT_HAND, fontSize: 22, color: PD.margin, marginBottom: 4, transform: 'rotate(-1deg)', display: 'inline-block' }}>
            spočítáno z ceníků ↘
          </div>
          <h1 className="text-[36px] md:text-[60px]" style={{ fontFamily: PD_FONT_DISPLAY, letterSpacing: '-0.025em', lineHeight: 0.98, fontWeight: 500, margin: '0 0 16px', color: PD.ink, maxWidth: 900 }}>
            Kolik stojí coworking v Česku
          </h1>
          <p style={para}>
            {day
              ? `Jednodenní vstup do coworkingu (day pass) stojí v Česku od ${formatCzk(day.min)} do ${formatCzk(day.max)}, medián je ${formatCzk(day.median)}. `
              : ''}
            {month
              ? `Měsíční členství v open space vychází na ${formatCzk(month.min)} až ${formatCzk(month.max)}, medián je ${formatCzk(month.median)}. `
              : ''}
            Čísla jsou spočítaná z ceníků, které zveřejňuje {sample}.
          </p>
          <p style={{ fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.2, color: PD.inkMuted, textTransform: 'uppercase', margin: '0 0 8px' }}>
            Aktualizováno {formatDateCs(updated)}
          </p>

          {stats.length > 0 && (
            <>
              <h2 style={h2}>Ceny podle typu vstupu a členství</h2>
              <div style={tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={th}>Typ</th>
                      <th style={th}>Nejnižší</th>
                      <th style={th}>Medián</th>
                      <th style={th}>Nejvyšší</th>
                      <th style={th}>Počet ceníků</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.map((s) => (
                      <tr key={s.key}>
                        <td style={td}>{PRICE_LABEL[s.key].name}<br /><span style={{ fontSize: 12, color: PD.inkMuted }}>{PRICE_LABEL[s.key].unit}</span></td>
                        <td style={td}>{formatCzk(s.min)}</td>
                        <td style={td}>{formatCzk(s.median)}</td>
                        <td style={td}>{formatCzk(s.max)}</td>
                        <td style={td}>{s.n}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {cityRows.length > 0 && (
            <>
              <h2 style={h2}>Ceny coworkingů podle města</h2>
              <p style={para}>
                Jen města, kde je v katalogu aspoň tři coworkingy. Cena "od" je nejnižší zveřejněná cena ve městě,
                v závorce je počet ceníků, ze kterých vychází.
              </p>
              <div style={tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={th}>Město</th>
                      <th style={th}>Coworkingů</th>
                      <th style={th}>S ceníkem</th>
                      <th style={th}>Day pass od</th>
                      <th style={th}>Měsíc v open space od</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cityRows.map((r) => (
                      <tr key={r.loc.slug}>
                        <td style={td}><Link href={`/coworkingy/${r.loc.slug}`} style={{ color: PD.accent }}>Coworking {r.loc.name}</Link></td>
                        <td style={td}>{r.total}</td>
                        <td style={td}>{r.priced}</td>
                        <td style={td}>{r.day ? `${formatCzk(r.day.min)} (${r.day.n})` : 'neuvádí se'}</td>
                        <td style={td}>{r.month ? `${formatCzk(r.month.min)} (${r.month.n})` : 'neuvádí se'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {cheapestDay.length >= 3 && (
            <>
              <h2 style={h2}>Nejlevnější day pass</h2>
              <ol style={{ ...para, paddingLeft: 22 }}>
                {cheapestDay.map(({ e, v }) => (
                  <li key={e.slug} style={{ marginBottom: 4 }}>
                    <Link href={`/coworking/${e.publicSlug}`} style={{ color: PD.accent }}>{e.cw.name}</Link>
                    {', '}
                    <Link href={cityHref(locations, e.cw.city)} style={{ color: PD.inkSoft }}>{e.cw.city}</Link>
                    {`: od ${formatCzk(v)} za den`}
                  </li>
                ))}
              </ol>
            </>
          )}

          {cheapestMonth.length >= 3 && (
            <>
              <h2 style={h2}>Nejlevnější měsíční členství v open space</h2>
              <ol style={{ ...para, paddingLeft: 22 }}>
                {cheapestMonth.map(({ e, v }) => (
                  <li key={e.slug} style={{ marginBottom: 4 }}>
                    <Link href={`/coworking/${e.publicSlug}`} style={{ color: PD.accent }}>{e.cw.name}</Link>
                    {', '}
                    <Link href={cityHref(locations, e.cw.city)} style={{ color: PD.inkSoft }}>{e.cw.city}</Link>
                    {`: od ${formatCzk(v)} za měsíc`}
                  </li>
                ))}
              </ol>
            </>
          )}

          <h2 style={h2}>Jak jsme to počítali</h2>
          <p style={para}>
            Vycházíme jen z cen, které coworkingy samy zveřejňují a které jsou v katalogu přiřazené ke konkrétnímu
            tarifu. Ceník má {sample}. Kde provozovatel cenu neuvádí nebo ji sděluje jen na vyžádání, žádné číslo
            nedopočítáváme a prostor do statistiky nevstupuje. Jde o ceny "od", tedy nejnižší variantu daného tarifu,
            a část provozovatelů je uvádí bez DPH. Medián je prostřední hodnota: polovina ceníků je levnější,
            polovina dražší. U malého počtu ceníků berte čísla jako orientační.
          </p>
          <p style={para}>
            Provozujete coworking a váš ceník tu chybí nebo neplatí?{' '}
            <Link href="/pro-coworkingy" style={{ color: PD.accent }}>Převezměte si profil</Link> a doplňte ho.
            Všechny prostory najdete v <Link href="/coworkingy" style={{ color: PD.accent }}>katalogu coworkingů</Link>,
            například {locations.filter((l) => l.hasPage && l.kind === 'city').slice(0, 3).map((l, i) => (
              <span key={l.slug}>{i > 0 ? ', ' : ''}<Link href={`/coworkingy/${l.slug}`} style={{ color: PD.accent }}>{locative(l)}</Link></span>
            ))}.
          </p>

          <FaqBlock title="Časté otázky o cenách coworkingu" faq={faq} />
          <LocationLinks locations={locations} country="CZ" />
        </article>
      </NotebookPaper>
    </div>
  );
}
