// Otázky a odpovědi skládané z dat katalogu. Každá odpověď je celá věta,
// která obstojí sama o sobě (dá se ocitovat bez okolního textu), říká, z kolika
// záznamů vychází, a otázka se vůbec nevypíše, když na ni data odpověď nemají.

import {
  type CatalogEntry, type CatalogLocation,
  hasPublishedPrice, locative, nameList, pluralCoworking, priceOf, priceStats,
} from '@/lib/catalog';
import { currencyOfAll, formatPrice } from '@/lib/country';

/** Formát ceny pro sadu záznamů: slovenské lokality mají eura, české koruny. */
const moneyFor = (entries: CatalogEntry[]) => {
  const currency = currencyOfAll(entries.map((e) => e.cw));
  return (n: number) => formatPrice(n, currency);
};
import { formatDateCs } from '@/lib/site';

export interface Faq {
  q: string;
  a: string;
}

const withAmenity = (entries: CatalogEntry[], key: string) =>
  entries.filter((e) => (e.cw.amenities || []).includes(key));

function verbJe(n: number): string {
  return n === 1 ? 'je' : n >= 2 && n <= 4 ? 'jsou' : 'je';
}

/** Věta o cenách v sadě záznamů, nebo null, když ceny nikdo neuvádí. */
export function priceSentence(entries: CatalogEntry[], where: string): string | null {
  const priced = entries.filter((e) => hasPublishedPrice(e.cw));
  if (priced.length === 0) return null;
  const stats = priceStats(entries);
  const fmt = moneyFor(entries);
  const parts: string[] = [];
  const day = stats.find((s) => s.key === 'dayPass');
  if (day) {
    parts.push(
      day.n === 1
        ? `Jednodenní vstup (day pass) uvádí ${day.cheapest.cw.name} od ${fmt(day.min)}.`
        : `Jednodenní vstup (day pass) začíná na ${fmt(day.min)} (${day.cheapest.cw.name}) a nejvyšší uváděná cena je ${fmt(day.max)}, vychází to z ${day.n} ceníků.`
    );
  }
  const month = stats.find((s) => s.key === 'openSpace');
  if (month) {
    parts.push(
      month.n === 1
        ? `Měsíční členství v open space uvádí ${month.cheapest.cw.name} od ${fmt(month.min)}.`
        : `Měsíční členství v open space začíná na ${fmt(month.min)} (${month.cheapest.cw.name}), nejvyšší uváděná cena je ${fmt(month.max)} (${month.n} ceníků).`
    );
  }
  const fix = stats.find((s) => s.key === 'fixDesk');
  if (fix) parts.push(`Vlastní stůl (fix desk) stojí od ${fmt(fix.min)} měsíčně (${fix.n === 1 ? fix.cheapest.cw.name : `${fix.n} ceníků`}).`);
  if (parts.length === 0) return null;
  const rest = entries.length - priced.length;
  return (
    `Ceník ${where} zveřejňuje ${priced.length} z ${entries.length} coworkingů v katalogu COWORKINGS.cz. ` +
    parts.join(' ') +
    (rest > 0 ? ` Zbylých ${rest} sděluje cenu na vyžádání.` : '') +
    ' Jde o ceny "od" tak, jak je uvádějí provozovatelé, část z nich je bez DPH.'
  );
}

export function locationFaq(loc: CatalogLocation, entries: CatalogEntry[], updated: string): Faq[] {
  const where = locative(loc);
  const fmt = moneyFor(entries);
  const faq: Faq[] = [];

  faq.push({
    q: `Kolik coworkingů je ${where}?`,
    a: `V katalogu COWORKINGS.cz ${verbJe(entries.length)} ke dni ${formatDateCs(updated)} ${entries.length} ${pluralCoworking(entries.length)} ${where}: ${nameList(entries, 15)}.`,
  });

  const prices = priceSentence(entries, where);
  if (prices) faq.push({ q: `Kolik stojí coworking ${where}?`, a: prices });

  const dayPass = entries
    .filter((e) => priceOf(e.cw, 'dayPass') != null)
    .sort((a, b) => priceOf(a.cw, 'dayPass')! - priceOf(b.cw, 'dayPass')!);
  if (dayPass.length >= 2) {
    faq.push({
      q: `Kde si ${where} koupit jednodenní vstup do coworkingu?`,
      a:
        `Cenu day passu ${where} uvádí ${dayPass.length} ${pluralCoworking(dayPass.length)}. Nejlevnější jsou: ` +
        dayPass.slice(0, 5).map((e) => `${e.cw.name} (od ${fmt(priceOf(e.cw, 'dayPass')!)})`).join(', ') +
        '.',
    });
  }

  const amenityQuestions: Array<{ key: string; q: string; lead: string }> = [
    { key: '24h_access', q: `Které coworkingy ${where} mají přístup 24/7?`, lead: 'Nepřetržitý přístup 24/7 uvádí' },
    { key: 'meeting_rooms', q: `Které coworkingy ${where} mají zasedací místnost?`, lead: 'Zasedací místnosti uvádí' },
    { key: 'parking', q: `Kde je ${where} coworking s parkováním?`, lead: 'Parkování uvádí' },
    { key: 'childcare', q: `Je ${where} coworking s hlídáním dětí?`, lead: 'Hlídání dětí uvádí' },
    { key: 'pet_friendly', q: `Kam ${where} do coworkingu se psem?`, lead: 'Jako pet-friendly se označuje' },
  ];
  for (const { key, q, lead } of amenityQuestions) {
    const list = withAmenity(entries, key);
    if (list.length === 0) continue;
    faq.push({
      q,
      a: `${lead} ${list.length} z ${entries.length} coworkingů ${where}: ${nameList(list, 12)}. Vybavení si před návštěvou ověřte u provozovatele.`,
    });
  }

  return faq;
}

export function faqJsonLd(faq: Faq[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

export function breadcrumbJsonLd(items: Array<{ name: string; url: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

export function itemListJsonLd(name: string, entries: CatalogEntry[], siteUrl: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    numberOfItems: entries.length,
    itemListElement: entries.map((e, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: e.cw.name,
      url: `${siteUrl}/coworking/${e.publicSlug}`,
    })),
  };
}
