import React from 'react';
import { PD } from './tokens';

/**
 * Brand logo coworkings.cz - značka "C" s tečkou + wordmark.
 * Oranžová je brandová konstanta loga (jasnější než PD.coral) - nepoužívat jinde v UI.
 */
export const LOGO_ORANGE = '#ee5a3a';

const LOGO_FONT = 'var(--font-quicksand), var(--font-inter-tight), system-ui, sans-serif';

export function PDLogoMark({ size = 30, ink = PD.ink }: { size?: number; ink?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', flexShrink: 0 }}
    >
      {/* "C" - otevřený prstenec s kulatými konci, ústí vpravo */}
      <path
        d="M 43.5 14.7 A 22 22 0 1 0 43.5 49.3"
        stroke={ink}
        strokeWidth={17}
        strokeLinecap="round"
      />
      <circle cx={52} cy={32} r={9} fill={LOGO_ORANGE} />
    </svg>
  );
}

interface PDLogoProps {
  variant?: 'horizontal' | 'stacked';
  /** Barva "C" a textu "coworkings" - na tmavém podkladu předej PD.paperWhite. */
  ink?: string;
  /** Výška značky v px; velikost textu se dopočítá. */
  markSize?: number;
}

export function PDLogo({ variant = 'horizontal', ink = PD.ink, markSize = 30 }: PDLogoProps) {
  const fontSize = Math.round(markSize * 0.68);
  const wordmark = (
    <span
      style={{
        fontFamily: LOGO_FONT,
        fontWeight: 700,
        fontSize,
        letterSpacing: '-0.4px',
        lineHeight: 1,
        whiteSpace: 'nowrap',
        color: ink,
      }}
    >
      coworkings<span style={{ color: LOGO_ORANGE }}>.cz</span>
    </span>
  );

  if (variant === 'stacked') {
    return (
      <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: Math.round(markSize * 0.28) }}>
        <PDLogoMark size={markSize} ink={ink} />
        {wordmark}
      </span>
    );
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: Math.round(markSize * 0.3) }}>
      <PDLogoMark size={markSize} ink={ink} />
      {wordmark}
    </span>
  );
}
