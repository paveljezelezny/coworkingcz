'use client';

// Error boundary pro celou aplikaci. Renderuje se uvnitř root layoutu, takže
// PDNav i PDFooter zůstávají a uživatel má kam odejít. Paper Diary tokeny,
// střízlivě - u chyby se nehodí washi dekorace ani vtipné hlášky.

import { useEffect } from 'react';
import Link from 'next/link';
import {
  PD,
  PD_FONT_DISPLAY,
  PD_FONT_BODY,
  PD_FONT_HAND,
  PD_FONT_MONO,
} from '@/components/paper-diary/tokens';
import { NotebookPaper } from '@/components/paper-diary/primitives';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Zatím jediné hlášení, které reálně funguje - konzole prohlížeče plus
    // Vercel log. Sentry na klientu není inicializované (chybí client config),
    // takže captureException by tu byl jen mrtvý import browser SDK.
    console.error('[error.tsx]', error);
  }, [error]);

  return (
    <div style={{ maxWidth: 1440, margin: '0 auto', background: PD.paper, fontFamily: PD_FONT_BODY }}>
      <NotebookPaper style={{ padding: '40px 20px 60px', minHeight: '58vh' }}>
        <div className="md:!pl-24 md:!pr-14 md:!pt-12">
          <div style={{ maxWidth: 620 }}>
            <div
              style={{
                fontFamily: PD_FONT_HAND, fontSize: 22, color: PD.margin,
                marginBottom: 4, transform: 'rotate(-1deg)', display: 'inline-block',
              }}
            >
              tohle se nemělo stát
            </div>
            <h1
              className="text-[32px] md:text-[48px]"
              style={{
                fontFamily: PD_FONT_DISPLAY, letterSpacing: '-0.025em', lineHeight: 1,
                fontWeight: 500, margin: '4px 0 12px', color: PD.ink,
              }}
            >
              Něco se pokazilo
            </h1>
            <p style={{ fontSize: 15, lineHeight: 1.65, color: PD.inkSoft, margin: '0 0 28px' }}>
              Stránku se nepodařilo načíst. Zkus to prosím znovu, většinou to pomůže.
              Když chyba zůstane, napiš nám a podíváme se na to.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button
                onClick={reset}
                style={{
                  padding: '14px 24px', background: PD.ink, color: PD.paperWhite,
                  border: 'none', cursor: 'pointer',
                  fontFamily: 'inherit', fontSize: 15, fontWeight: 600,
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                }}
              >
                Zkusit znovu
              </button>
              <Link
                href="/"
                style={{
                  padding: '14px 24px', background: PD.paperWhite, color: PD.ink,
                  border: `1px solid ${PD.rule}`, textDecoration: 'none',
                  fontFamily: 'inherit', fontSize: 15, fontWeight: 600,
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                }}
              >
                Na hlavní stranu <span style={{ fontSize: 18 }}>→</span>
              </Link>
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

            <p style={{ fontSize: 14, color: PD.inkMuted, margin: '20px 0 0' }}>
              Potřebuješ pomoc?{' '}
              <a href="mailto:info@coworkings.cz" style={{ color: PD.accent, fontWeight: 600 }}>
                info@coworkings.cz
              </a>
            </p>
          </div>
        </div>
      </NotebookPaper>
    </div>
  );
}
