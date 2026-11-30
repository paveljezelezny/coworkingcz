// Blok otázek a odpovědí. Server komponenta: text je celý v HTML, žádné
// rozbalování přes JavaScript, takže ho roboti i čtečky vidí stejně jako člověk.

import React from 'react';
import { PD, PD_FONT_DISPLAY, PD_FONT_MONO } from '@/components/paper-diary/tokens';
import type { Faq } from '@/lib/catalog-faq';

export function FaqBlock({ title, faq }: { title: string; faq: Faq[] }) {
  if (faq.length === 0) return null;
  return (
    <section style={{ marginTop: 44, maxWidth: 820 }}>
      <h2 style={{ fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.5, color: PD.inkMuted, textTransform: 'uppercase', fontWeight: 400, margin: '0 0 14px' }}>
        - {title}
      </h2>
      {faq.map((f) => (
        <div key={f.q} style={{ padding: '14px 0', borderTop: `1px dashed ${PD.rule}` }}>
          <h3 style={{ fontFamily: PD_FONT_DISPLAY, fontSize: 19, fontWeight: 500, letterSpacing: '-0.015em', color: PD.ink, margin: '0 0 6px' }}>
            {f.q}
          </h3>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: PD.inkSoft, margin: 0 }}>{f.a}</p>
        </div>
      ))}
    </section>
  );
}
