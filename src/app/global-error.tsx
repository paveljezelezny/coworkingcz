'use client';

// Globální error boundary - chytá i chyby v root layoutu, takže musí vykreslit
// vlastní <html> a <body>. Běží bez layoutu, tedy bez globals.css a bez Google
// fontů: barvy proto bereme z Paper Diary tokenů inline a u písma spoléháme na
// systémový fallback. Odkaz je obyčejné <a> - z téhle obrazovky chceme plný
// reload, ne klientskou navigaci.

import { useEffect } from 'react';
import { PD, PD_FONT_DISPLAY, PD_FONT_BODY, PD_FONT_MONO } from '@/components/paper-diary/tokens';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Viz komentář v error.tsx - Sentry na klientu zatím není inicializované.
    console.error('[global-error.tsx]', error);
  }, [error]);

  return (
    <html lang="cs">
      <body
        style={{
          margin: 0, minHeight: '100vh',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '40px 20px',
          background: PD.paper, color: PD.ink, fontFamily: PD_FONT_BODY,
        }}
      >
        <div style={{ maxWidth: 560, width: '100%' }}>
          <div
            style={{
              fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.5,
              textTransform: 'uppercase', color: PD.margin, marginBottom: 10,
            }}
          >
            COWORKINGS.cz
          </div>
          <h1
            style={{
              fontFamily: PD_FONT_DISPLAY, fontSize: 36, lineHeight: 1.05,
              letterSpacing: '-0.025em', fontWeight: 500, margin: '0 0 12px',
            }}
          >
            Aplikace se zastavila
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.65, color: PD.inkSoft, margin: '0 0 28px' }}>
            Narazili jsme na chybu, ze které se stránka neumí sama vzpamatovat.
            Zkus to prosím znovu. Když to nepomůže, napiš nám na{' '}
            <a href="mailto:info@coworkings.cz" style={{ color: PD.accent, fontWeight: 600 }}>
              info@coworkings.cz
            </a>
            .
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button
              onClick={reset}
              style={{
                padding: '14px 24px', background: PD.ink, color: PD.paperWhite,
                border: 'none', cursor: 'pointer',
                fontFamily: 'inherit', fontSize: 15, fontWeight: 600,
              }}
            >
              Zkusit znovu
            </button>
            <a
              href="/"
              style={{
                padding: '14px 24px', background: PD.paperWhite, color: PD.ink,
                border: `1px solid ${PD.rule}`, textDecoration: 'none',
                fontFamily: 'inherit', fontSize: 15, fontWeight: 600,
              }}
            >
              Na hlavní stranu →
            </a>
          </div>

          {error.digest && (
            <p
              style={{
                fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.2,
                color: PD.inkMuted, textTransform: 'uppercase', margin: '28px 0 0',
              }}
            >
              Kód chyby: {error.digest}
            </p>
          )}
        </div>
      </body>
    </html>
  );
}
