// 404 - sjednoceno s error.tsx do Paper Diary. Dřív tu byl starý modro-oranžový
// gradient z první verze webu, který se po přechodu na PD chrome rozcházel
// se zbytkem stránek. Server component, žádný stav.

import Link from 'next/link';
import {
  PD,
  PD_FONT_DISPLAY,
  PD_FONT_BODY,
  PD_FONT_HAND,
} from '@/components/paper-diary/tokens';
import { NotebookPaper } from '@/components/paper-diary/primitives';

export default function NotFound() {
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
              slepá ulička
            </div>
            <div
              className="text-[64px] md:text-[88px]"
              style={{
                fontFamily: PD_FONT_DISPLAY, fontWeight: 500, letterSpacing: '-0.05em',
                lineHeight: 0.9, color: PD.margin, margin: '0 0 4px',
              }}
            >
              404
            </div>
            <h1
              className="text-[32px] md:text-[48px]"
              style={{
                fontFamily: PD_FONT_DISPLAY, letterSpacing: '-0.025em', lineHeight: 1,
                fontWeight: 500, margin: '0 0 12px', color: PD.ink,
              }}
            >
              Stránka nenalezena
            </h1>
            <p style={{ fontSize: 15, lineHeight: 1.65, color: PD.inkSoft, margin: '0 0 28px' }}>
              Tuhle adresu neznáme. Možná se stránka přestěhovala, nebo v odkazu
              zůstal překlep. Zkus začít od katalogu coworkingů.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Link
                href="/coworkingy"
                style={{
                  padding: '14px 24px', background: PD.ink, color: PD.paperWhite,
                  border: 'none', textDecoration: 'none',
                  fontFamily: 'inherit', fontSize: 15, fontWeight: 600,
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                }}
              >
                Procházet coworkingy <span style={{ fontSize: 18 }}>→</span>
              </Link>
              <Link
                href="/"
                style={{
                  padding: '14px 24px', background: PD.paperWhite, color: PD.ink,
                  border: `1px solid ${PD.rule}`, textDecoration: 'none',
                  fontFamily: 'inherit', fontSize: 15, fontWeight: 600,
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                }}
              >
                Na hlavní stranu
              </Link>
            </div>

            <p style={{ fontSize: 14, color: PD.inkMuted, margin: '28px 0 0' }}>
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
