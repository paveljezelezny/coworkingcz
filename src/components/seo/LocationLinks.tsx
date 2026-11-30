// Rozcestník měst a krajů. Server komponenta, jen odkazy. Drží katalog, stránky
// měst a přehled cen propojené, aby se na každou lokalitu dalo dojít na dva kliky.

import React from 'react';
import Link from 'next/link';
import { PD, PD_FONT_MONO } from '@/components/paper-diary/tokens';
import type { CatalogLocation } from '@/lib/catalog';

const chip: React.CSSProperties = {
  padding: '4px 11px', fontSize: 13, border: `1px solid ${PD.rule}`, borderRadius: 99,
  background: PD.paperWhite, color: PD.inkSoft, textDecoration: 'none', display: 'inline-block',
};
const label: React.CSSProperties = {
  fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.5, color: PD.inkMuted,
  textTransform: 'uppercase', fontWeight: 400, margin: '0 0 10px',
};

export function LocationLinks({ locations, currentSlug }: { locations: CatalogLocation[]; currentSlug?: string }) {
  const pages = locations.filter((l) => l.hasPage && l.slug !== currentSlug);
  const cities = pages.filter((l) => l.kind === 'city');
  const regions = pages.filter((l) => l.kind === 'region');
  if (pages.length === 0) return null;
  return (
    <nav aria-label="Coworkingy podle města a kraje" style={{ marginTop: 44 }}>
      {cities.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <h2 style={label}>- Coworkingy podle města</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {cities.map((l) => (
              <Link key={l.slug} href={`/coworkingy/${l.slug}`} style={chip}>
                Coworking {l.name} ({l.count})
              </Link>
            ))}
          </div>
        </div>
      )}
      {regions.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <h2 style={label}>- Coworkingy podle kraje</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {regions.map((l) => (
              <Link key={l.slug} href={`/coworkingy/${l.slug}`} style={chip}>
                {l.name} ({l.count})
              </Link>
            ))}
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Link href="/coworkingy" style={chip}>Všechny coworkingy v ČR</Link>
        <Link href="/coworkingy/ceny" style={chip}>Kolik stojí coworking</Link>
        <Link href="/mapa" style={chip}>Mapa coworkingů</Link>
      </div>
    </nav>
  );
}
