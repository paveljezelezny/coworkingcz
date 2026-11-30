'use client';

// Klientská část katalogu /coworkingy: filtry, chipy a mřížka karet nad daty,
// která připraví server komponenta (app/coworkingy/page.tsx). Seznam se tady
// schválně nefetchuje - karty i odkazy na detaily musí být už v serverovém
// HTML, jinak je roboti nevidí. Filtrování zůstává klientské.

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AMENITY_LABELS } from '@/lib/types';
import { type Country, type Currency, COUNTRY_LABEL, currencyOf, formatPrice } from '@/lib/country';
import { PD, PD_FONT_DISPLAY, PD_FONT_BODY, PD_FONT_HAND, PD_FONT_MONO } from '@/components/paper-diary/tokens';
import { NotebookPaper, Stamp, PhotoPlaceholder } from '@/components/paper-diary/primitives';

/** Jedna karta katalogu. Schválně jen fieldy, které katalog renderuje nebo
 *  filtruje - celá statická data mají 150 kB a do klienta nepatří. */
export interface CatalogItem {
  id: string;
  /** Interní slug - klíč pro stav vlastnictví z /api/coworking-edits/bulk-status. */
  slug: string;
  /** Veřejný slug (customSlug, jinak interní) - z něj se staví odkaz na detail. */
  publicSlug: string;
  name: string;
  city: string;
  /** Země; podle ní se katalog dělí na Česko a Slovensko a volí měna cen. */
  country: Country;
  /** Ulice a číslo. Na kartě stojí před městem; prázdné se vynechá. */
  address?: string;
  /** V katalogu se jen prohledává, na stránkách měst se i vypisuje (detailed). */
  shortDescription: string;
  /** Primární fotka; zbytek galerie je až na detailu. */
  photo: string | null;
  amenities: string[];
  capacity: number | null;
  fromHourly: number | null;
  fromDay: number | null;
  fromMonth: number | null;
  isVerified: boolean;
  isFeatured: boolean;
}

/** Výchozí stav filtrů z URL - viz parseFilters v page.tsx. */
export interface CatalogFilters {
  q: string;
  city: string;
  amenities: string[];
  dayMax: number;
  country: Country;
}

const QUICK_CITIES = ['Vše', 'Praha', 'Brno', 'Ostrava', 'Plzeň', 'Olomouc', 'Liberec'];
// Jen klíče, které existují v AMENITY_LABELS a v datech - 'lounge' a 'kids_zone'
// nemají překlad ani jediný coworking, takže chip vedl na prázdný výsledek.
const TOP_AMENITIES = ['wifi', 'meeting_rooms', '24h_access', 'parking', 'kitchen', 'reception', 'events', 'phone_booth', 'printer', 'cafe', 'terrace', 'childcare'];
const TONE_BY_CITY: Record<string, 'amber' | 'moss' | 'coral' | 'accent' | 'ink'> = {
  Praha: 'accent', Brno: 'moss', Ostrava: 'coral', Plzeň: 'amber',
  Olomouc: 'moss', Liberec: 'accent',
};
// Horní hranice slideru = "bez limitu" (musí sedět s limity v page.tsx)
const DAY_MAX = 1000;
const MONTH_MAX = 15000;

/** Rozsahy cenových sliderů podle měny. Eura se nepřepočítávají na koruny. */
const LIMITS: Record<Currency, { dayMin: number; dayMax: number; dayStep: number; monthMin: number; monthMax: number; monthStep: number }> = {
  CZK: { dayMin: 100, dayMax: DAY_MAX, dayStep: 50, monthMin: 2000, monthMax: MONTH_MAX, monthStep: 500 },
  EUR: { dayMin: 5, dayMax: 50, dayStep: 1, monthMin: 50, monthMax: 600, monthStep: 10 },
};

const HEADLINE: Record<Country, string> = { CZ: 'Coworkingy v ČR', SK: 'Coworkingy na Slovensku' };

function pluralize(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

export function CatalogClient({ items, filters, children }: {
  items: CatalogItem[];
  filters: CatalogFilters;
  /** Serverový obsah pod mřížkou (rozcestník měst a krajů). */
  children?: React.ReactNode;
}) {
  const [country, setCountry] = useState<Country>(filters.country);
  const currency = currencyOf(country);
  const lim = LIMITS[currency];
  const [searchQuery, setSearchQuery] = useState(filters.q);
  const [cityText, setCityText] = useState(filters.city);
  const [cityChip, setCityChip] = useState('Vše');
  const [dayMax, setDayMax] = useState(filters.dayMax);
  const [monthMax, setMonthMax] = useState(LIMITS[currencyOf(filters.country)].monthMax);
  const [minCapacity, setMinCapacity] = useState(0);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>(filters.amenities);
  // Když filtr přišel z odkazu (chipy na homepage), ať je panel hned otevřený
  const [expanded, setExpanded] = useState(filters.amenities.length > 0 || (filters.country === 'CZ' && filters.dayMax < DAY_MAX));
  const [ownershipStatuses, setOwnershipStatuses] = useState<Record<string, string>>({});

  useEffect(() => {
    let mounted = true;
    // Best-effort fetch of ownership statuses (works only when authenticated; silently fails otherwise)
    fetch('/api/coworking-edits/bulk-status')
      .then((r) => (r.ok ? r.json() : { statuses: {} }))
      .then((d) => mounted && setOwnershipStatuses(d.statuses || {}))
      .catch(() => { /* silent */ });
    return () => { mounted = false; };
  }, []);

  const countryCounts = useMemo(() => {
    const c: Record<Country, number> = { CZ: 0, SK: 0 };
    items.forEach((cw) => { c[cw.country] += 1; });
    return c;
  }, [items]);
  // Katalog je rozdělený podle země: české a slovenské prostory se nemíchají
  // (jiná měna, jiná města). Přepínač se ukáže, jen když nějaké slovenské jsou.
  const inCountry = useMemo(() => items.filter((cw) => cw.country === country), [items, country]);

  const cities = useMemo(() => {
    const counts: Record<string, number> = {};
    inCountry.forEach((cw) => { counts[cw.city] = (counts[cw.city] || 0) + 1; });
    return Object.entries(counts).map(([city, count]) => ({ city, count })).sort((a, b) => b.count - a.count);
  }, [inCountry]);

  const quickCities = country === 'CZ'
    ? QUICK_CITIES
    : ['Vše', ...cities.slice(0, 6).map((c) => c.city)];

  const switchCountry = (c: Country) => {
    if (c === country) return;
    setCountry(c); setCityChip('Vše'); setCityText('');
    setDayMax(LIMITS[currencyOf(c)].dayMax); setMonthMax(LIMITS[currencyOf(c)].monthMax);
  };

  const filtered = useMemo(() => {
    let r = inCountry;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      r = r.filter((cw) => cw.name.toLowerCase().includes(q) || (cw.shortDescription || '').toLowerCase().includes(q) || cw.city.toLowerCase().includes(q));
    }
    const cityFilter = cityText.trim() || (cityChip !== 'Vše' ? cityChip : '');
    if (cityFilter) r = r.filter((cw) => cw.city.toLowerCase().includes(cityFilter.toLowerCase()));
    if (dayMax < lim.dayMax) r = r.filter((cw) => !cw.fromDay || cw.fromDay <= dayMax);
    if (monthMax < lim.monthMax) r = r.filter((cw) => !cw.fromMonth || cw.fromMonth <= monthMax);
    if (minCapacity > 0) r = r.filter((cw) => !cw.capacity || cw.capacity >= minCapacity);
    if (selectedAmenities.length > 0) r = r.filter((cw) => selectedAmenities.every((a) => (cw.amenities || []).includes(a)));
    // featured first (kopie, ať se nemutuje pole z props)
    return [...r].sort((a, b) => (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0));
  }, [inCountry, searchQuery, cityText, cityChip, dayMax, monthMax, lim, minCapacity, selectedAmenities]);

  const toggleAmenity = (a: string) => setSelectedAmenities((prev) => prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]);
  const reset = () => {
    setSearchQuery(''); setCityText(''); setCityChip('Vše');
    setDayMax(lim.dayMax); setMonthMax(lim.monthMax); setMinCapacity(0); setSelectedAmenities([]);
  };
  const activeFilters = (searchQuery ? 1 : 0) + (cityText ? 1 : 0) + (cityChip !== 'Vše' ? 1 : 0) +
    (dayMax < lim.dayMax ? 1 : 0) + (monthMax < lim.monthMax ? 1 : 0) + (minCapacity > 0 ? 1 : 0) + selectedAmenities.length;

  return (
    <div style={{ maxWidth: 1440, margin: '0 auto', background: PD.paper, fontFamily: PD_FONT_BODY }}>
      <NotebookPaper style={{ padding: '32px 20px 50px' }}>
        <div className="md:!pl-24 md:!pr-14 md:!pt-10">
          {/* Header */}
          <div className="flex flex-col md:flex-row" style={{ alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 24, gap: 8 }}>
            <div>
              <div style={{ fontFamily: PD_FONT_HAND, fontSize: 22, color: PD.margin, marginBottom: 4, transform: 'rotate(-1deg)', display: 'inline-block' }}>
                šuplík I. ↘
              </div>
              <h1 className="text-[40px] md:text-[64px]" style={{ fontFamily: PD_FONT_DISPLAY, letterSpacing: '-0.025em', lineHeight: 0.95, fontWeight: 500, margin: 0, color: PD.ink }}>
                {HEADLINE[country]}
              </h1>
              <p style={{ fontSize: 14, color: PD.inkSoft, marginTop: 10, maxWidth: 500 }}>
                {inCountry.length} {pluralize(inCountry.length, 'prostor', 'prostory', 'prostorů')}, {cities.length} {pluralize(cities.length, 'město', 'města', 'měst')}. Seřazeno dle doporučení redakce.
              </p>
            </div>
            <div className="hidden md:block" style={{ fontFamily: PD_FONT_HAND, fontSize: 17, color: PD.inkMuted }}>
              ↘ str. 12 / Vol. VII
            </div>
          </div>

          {/* Filter block */}
          <div style={{ background: PD.paperWhite, border: `1.5px solid ${PD.ink}`, boxShadow: '4px 4px 0 rgba(0,0,0,0.08)', marginBottom: 24 }}>
            {/* Row 1: search + city + toggle */}
            <div className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr_auto]" style={{ borderBottom: `1px dashed ${PD.rule}` }}>
              <div style={{ padding: '12px 16px', borderBottom: `1px dashed ${PD.rule}` }} className="md:!border-b-0 md:!border-r md:!border-r-[var(--pd-rule)] md:!border-dashed">
                <div style={{ fontFamily: PD_FONT_MONO, fontSize: 10, letterSpacing: 1.5, color: PD.inkMuted, textTransform: 'uppercase', marginBottom: 4 }}>
                  Název coworkingu
                </div>
                <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Locus, Impact Hub, Opero…" style={{ width: '100%', border: 'none', background: 'transparent', fontFamily: 'inherit', fontSize: 16, outline: 'none', color: PD.ink }} />
              </div>
              <div style={{ padding: '12px 16px', borderBottom: `1px dashed ${PD.rule}` }} className="md:!border-b-0 md:!border-r md:!border-r-[var(--pd-rule)] md:!border-dashed">
                <div style={{ fontFamily: PD_FONT_MONO, fontSize: 10, letterSpacing: 1.5, color: PD.inkMuted, textTransform: 'uppercase', marginBottom: 4 }}>
                  Město / lokalita
                </div>
                <input value={cityText} onChange={(e) => { setCityText(e.target.value); setCityChip('Vše'); }} placeholder={country === 'SK' ? 'Bratislava, Košice, Žilina…' : 'Praha 3, Vinohrady, Brno…'} style={{ width: '100%', border: 'none', background: 'transparent', fontFamily: 'inherit', fontSize: 16, outline: 'none', color: PD.ink }} />
              </div>
              <button onClick={() => setExpanded(!expanded)} style={{ padding: '14px 22px', background: expanded ? PD.ink : 'transparent', color: expanded ? PD.paperWhite : PD.ink, border: 'none', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                {expanded ? 'Skrýt filtr' : 'Více filtrů'}
                {activeFilters > 0 && (
                  <span style={{ background: PD.margin, color: '#fff', borderRadius: 99, fontSize: 11, padding: '1px 7px', fontFamily: PD_FONT_MONO }}>
                    {activeFilters}
                  </span>
                )}
                <span style={{ fontSize: 11, opacity: 0.7 }}>{expanded ? '▲' : '▼'}</span>
              </button>
            </div>

            {/* Země - jen když jsou v katalogu i slovenské prostory */}
            {countryCounts.SK > 0 && (
              <div role="group" aria-label="Země" style={{ display: 'flex', gap: 6, padding: '10px 16px 0', flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontFamily: PD_FONT_HAND, fontSize: 18, color: PD.inkMuted, marginRight: 4 }}>země:</span>
                {(['CZ', 'SK'] as Country[]).map((c) => {
                  const active = country === c;
                  return (
                    <button key={c} type="button" aria-pressed={active} onClick={() => switchCountry(c)} style={{ padding: '5px 12px', fontSize: 13, fontWeight: 600, border: `1.5px solid ${PD.ink}`, background: active ? PD.ink : PD.paperWhite, color: active ? PD.paperWhite : PD.ink, fontFamily: 'inherit', cursor: 'pointer', borderRadius: 99 }}>
                      {COUNTRY_LABEL[c]} <span style={{ fontFamily: PD_FONT_MONO, fontSize: 11, opacity: 0.75 }}>{countryCounts[c]}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* City chips */}
            <div style={{ display: 'flex', gap: 6, padding: '10px 16px', flexWrap: 'wrap', alignItems: 'center', borderBottom: expanded ? `1px dashed ${PD.rule}` : 'none' }}>
              <span style={{ fontFamily: PD_FONT_HAND, fontSize: 18, color: PD.inkMuted, marginRight: 4 }}>rychle:</span>
              {quickCities.map((c) => {
                const active = cityChip === c && !cityText;
                return (
                  <button key={c} onClick={() => { setCityChip(c); setCityText(''); }} style={{ padding: '4px 10px', fontSize: 12, border: `1.5px solid ${active ? PD.ink : PD.rule}`, background: active ? PD.ink : PD.paperWhite, color: active ? PD.paperWhite : PD.inkSoft, fontFamily: 'inherit', cursor: 'pointer', borderRadius: 99 }}>
                    {c}
                  </button>
                );
              })}
            </div>

            {/* Expanded filters */}
            {expanded && (
              <div style={{ padding: '18px 18px 18px' }}>
                <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 24, marginBottom: 18 }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
                      <span style={{ fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.2, color: PD.inkMuted, textTransform: 'uppercase' }}>Day pass</span>
                      <span style={{ fontFamily: PD_FONT_DISPLAY, fontSize: 16, fontWeight: 500 }}>{dayMax < lim.dayMax ? `do ${formatPrice(dayMax, currency)}` : 'bez limitu'}</span>
                    </div>
                    <input type="range" min={lim.dayMin} max={lim.dayMax} step={lim.dayStep} value={dayMax} onChange={(e) => setDayMax(+e.target.value)} style={{ width: '100%', accentColor: PD.margin }} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
                      <span style={{ fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.2, color: PD.inkMuted, textTransform: 'uppercase' }}>Měsíc</span>
                      <span style={{ fontFamily: PD_FONT_DISPLAY, fontSize: 16, fontWeight: 500 }}>{monthMax < lim.monthMax ? `do ${formatPrice(monthMax, currency)}` : 'bez limitu'}</span>
                    </div>
                    <input type="range" min={lim.monthMin} max={lim.monthMax} step={lim.monthStep} value={monthMax} onChange={(e) => setMonthMax(+e.target.value)} style={{ width: '100%', accentColor: PD.margin }} />
                  </div>
                  <div>
                    <div style={{ fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.2, color: PD.inkMuted, textTransform: 'uppercase', marginBottom: 6 }}>Kapacita (počet lidí)</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {[{ v: 0, l: 'libovolná' }, { v: 1, l: '1' }, { v: 4, l: '2-4' }, { v: 8, l: '5-8' }, { v: 20, l: '9-20' }, { v: 50, l: '20+' }].map((c) => (
                        <button key={c.v} onClick={() => setMinCapacity(c.v)} style={{ padding: '4px 10px', fontSize: 12, border: `1.5px solid ${minCapacity === c.v ? PD.ink : PD.rule}`, background: minCapacity === c.v ? PD.ink : PD.paperLt, color: minCapacity === c.v ? PD.paperWhite : PD.inkSoft, fontFamily: 'inherit', cursor: 'pointer', borderRadius: 99 }}>{c.l}</button>
                      ))}
                    </div>
                  </div>
                </div>
                <div>
                  <div style={{ fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.2, color: PD.inkMuted, textTransform: 'uppercase', marginBottom: 8 }}>Vybavení</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {TOP_AMENITIES.map((a) => {
                      const on = selectedAmenities.includes(a);
                      return (
                        <button key={a} onClick={() => toggleAmenity(a)} style={{ padding: '5px 12px', fontSize: 12, border: `1.5px solid ${on ? PD.moss : PD.rule}`, background: on ? PD.moss : PD.paperLt, color: on ? '#fff' : PD.inkSoft, fontFamily: 'inherit', cursor: 'pointer', borderRadius: 99, display: 'flex', alignItems: 'center', gap: 5 }}>
                          <span style={{ fontSize: 10, opacity: on ? 1 : 0.4 }}>{on ? '✓' : '+'}</span>
                          {AMENITY_LABELS[a] || a}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="flex flex-col md:flex-row" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '10px 16px', borderTop: `1.5px solid ${PD.ink}`, background: PD.paperLt, gap: 8 }}>
              <div style={{ fontSize: 13 }}>
                <b style={{ fontFamily: PD_FONT_DISPLAY, fontSize: 20, letterSpacing: '-0.015em' }}>{filtered.length}</b>
                <span style={{ color: PD.inkSoft, marginLeft: 6 }}>
                  {pluralize(filtered.length, 'coworking nalezen', 'coworkingy nalezeny', 'coworkingů nalezeno')}
                  {activeFilters > 0 ? ` · ${activeFilters} aktivních filtrů` : ''}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 14, alignItems: 'center', fontSize: 13, flexWrap: 'wrap' }}>
                {activeFilters > 0 && (
                  <button onClick={reset} style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: PD_FONT_HAND, fontSize: 18, color: PD.margin }}>
                    vymazat filtry ✕
                  </button>
                )}
                <Link href="/mapa" style={{ color: PD.inkMuted, textDecoration: 'none' }}>Zobrazit na mapě →</Link>
              </div>
            </div>
          </div>

          {/* Grid */}
          {filtered.length === 0 ? (
            <div style={{ padding: '60px 0', textAlign: 'center' }}>
              <div style={{ fontFamily: PD_FONT_HAND, fontSize: 36, color: PD.inkMuted, marginBottom: 8, transform: 'rotate(-2deg)', display: 'inline-block' }}>
                ¯\_(ツ)_/¯
              </div>
              <div style={{ fontSize: 16, color: PD.inkSoft }}>Nic jsme nenašli. Zkus zmírnit filtry.</div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" style={{ gap: 22 }}>
              {filtered.map((s, i) => (
                <CatalogCard
                  key={s.id}
                  item={s}
                  index={i}
                  status={ownershipStatuses[s.slug]}
                  selectedAmenities={selectedAmenities}
                />
              ))}
            </div>
          )}
          {children}
        </div>
      </NotebookPaper>
    </div>
  );
}

export function CatalogCard({ item, index, status, selectedAmenities = [], detailed = false }: {
  item: CatalogItem;
  index: number;
  status?: string;
  selectedAmenities?: string[];
  /** Stránky měst: karta navíc vypíše krátký popis. */
  detailed?: boolean;
}) {
  // Většina fotek je hotlink na cizí web - když se nenačte, karta nesmí zůstat
  // s dírou, ale spadne na kreslený placeholder.
  const [photoFailed, setPhotoFailed] = useState(false);
  const tone = TONE_BY_CITY[item.city] || 'ink';
  const showPhoto = item.photo != null && !photoFailed;

  const badgeBase = { position: 'absolute', top: 12, left: 12, zIndex: 2, fontSize: 10, padding: '3px 8px', borderRadius: 3, fontFamily: PD_FONT_MONO, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase' as const };

  return (
    <Link href={`/coworking/${item.publicSlug}`} style={{ background: PD.paperWhite, border: `1px solid ${PD.rule}`, padding: 10, transform: `rotate(${(index % 3 - 1) * 0.4}deg)`, boxShadow: '3px 4px 0 rgba(0,0,0,0.07)', position: 'relative', textDecoration: 'none', display: 'block' }}>
      {item.isVerified && (
        <div style={{ position: 'absolute', top: 14, right: 14, zIndex: 2 }}>
          <Stamp rotate={6}>ověřeno</Stamp>
        </div>
      )}
      {status === 'owned_by_me' && <div style={{ ...badgeBase, background: '#dcfce7', color: '#15803d', border: '1px solid #15803d' } as any}>✓ Spravuješ</div>}
      {status === 'pending_mine' && <div style={{ ...badgeBase, background: '#fef3c7', color: '#b45309', border: '1px solid #b45309' } as any}>⏳ Čekáš</div>}
      {status === 'transfer_pending_mine' && <div style={{ ...badgeBase, background: '#dbeafe', color: '#1e40af', border: '1px solid #1e40af' } as any}>⇄ Převod</div>}
      {status === 'owned_by_other' && <div style={{ ...badgeBase, background: '#f3f4f6', color: '#4b5563', border: '1px solid #9ca3af' } as any}>🔒 Spravováno</div>}
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.photo as string} alt={item.name} loading="lazy" decoding="async" onError={() => setPhotoFailed(true)} style={{ width: '100%', height: 170, objectFit: 'cover', display: 'block' }} />
      ) : (
        <PhotoPlaceholder label={item.name.toLowerCase()} tone={tone} style={{ height: 170 }} />
      )}
      <div style={{ padding: '12px 8px 4px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
          <h3 style={{ fontFamily: PD_FONT_DISPLAY, fontSize: 18, fontWeight: 500, letterSpacing: '-0.015em', color: PD.ink, margin: 0 }}>
            {item.name}
          </h3>
        </div>
        <div style={{ fontSize: 12, color: PD.inkMuted, marginBottom: 8 }}>
          {[item.address, item.city].filter(Boolean).join(', ')}
        </div>
        {detailed && item.shortDescription && (
          <p style={{ fontSize: 13, lineHeight: 1.5, color: PD.inkSoft, margin: '0 0 8px' }}>{item.shortDescription}</p>
        )}
        {item.amenities && item.amenities.length > 0 && (
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
            {item.amenities.slice(0, 4).map((t) => (
              <span key={t} style={{ fontSize: 10, padding: '2px 7px', border: `1px solid ${selectedAmenities.includes(t) ? PD.moss : PD.rule}`, borderRadius: 99, color: selectedAmenities.includes(t) ? PD.moss : PD.inkSoft, fontFamily: PD_FONT_MONO, fontWeight: selectedAmenities.includes(t) ? 700 : 400 }}>
                {AMENITY_LABELS[t] || t}
              </span>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 8, borderTop: `1px dashed ${PD.ruleSoft}`, fontSize: 11, color: PD.inkMuted, gap: 4, flexWrap: 'wrap' }}>
          <span>
            {item.fromHourly != null && <>od <b style={{ color: PD.ink, fontSize: 13 }}>{formatPrice(item.fromHourly, currencyOf(item.country))}</b>/h</>}
            {item.fromHourly == null && item.fromDay != null && <>den od <b style={{ color: PD.ink, fontSize: 13 }}>{formatPrice(item.fromDay, currencyOf(item.country))}</b></>}
            {item.fromHourly == null && item.fromDay == null && item.fromMonth != null && <>měsíc od <b style={{ color: PD.ink, fontSize: 13 }}>{formatPrice(item.fromMonth, currencyOf(item.country))}</b></>}
            {item.fromHourly == null && item.fromDay == null && item.fromMonth == null && <>cena na vyžádání</>}
          </span>
          <span style={{ fontFamily: PD_FONT_HAND, fontSize: 16, color: PD.margin }}>zobrazit →</span>
        </div>
      </div>
    </Link>
  );
}
