// Paper Diary - design tokens (single source of truth)
// Mirror of CSS proměnných v globals.css. Pro inline style v TSX.

export const PD = {
  paper:      '#fbfbf2',  // hlavní BG (změna z #efe9dc - bělejší tón)
  paperLt:    '#f5f3e6',  // lehce krémový akcent (sidebary, hover BG)
  paperWhite: '#ffffff',  // karty, dialogy - čistá bílá pro elevation
  paperWarm:  '#fdfbf4',  // původní krémová - pro letterhead a maily
  ink:        '#1a1a1a',
  inkSoft:    '#3a3a3a',
  inkMuted:   '#6b6558',
  rule:       '#d9d1bf',
  ruleSoft:   '#e6dfcb',
  margin:     '#c76a54',
  accent:     '#2e5fa1',
  amber:      '#c59a3a',
  moss:       '#6d8862',
  coral:      '#c76a54',
} as const;

// Proměnné nastavuje next/font na <html>, viz src/app/fonts.ts. Fonty hostujeme
// sami, aby se při návštěvě nechodilo pro písma na Google.
export const PD_FONT_DISPLAY = 'var(--font-inter-tight), system-ui, sans-serif';
export const PD_FONT_BODY    = 'var(--font-inter), system-ui, sans-serif';
export const PD_FONT_HAND    = 'var(--font-caveat), "Bradley Hand", cursive';
export const PD_FONT_MONO    = 'ui-monospace, "JetBrains Mono", Menlo, monospace';

export const PD_PAPER_BG = `
  repeating-linear-gradient(0deg, transparent 0 27px, rgba(0,0,0,0.03) 27px 28px),
  ${PD.paper}
`;

export type PdTone = 'ink' | 'amber' | 'moss' | 'coral' | 'accent';
export const toneColor = (t: PdTone | string | undefined): string =>
  (PD as Record<string, string>)[t ?? 'accent'] ?? PD.accent;

// Event tag → tone (single source of truth)
export const PD_EVENT_KIND_TONE: Record<string, PdTone> = {
  Workshop:   'amber',
  Meetup:     'accent',
  Networking: 'moss',
  Komunita:   'coral',
};
export const eventTone = (e: { tag?: string; tone?: PdTone }): PdTone =>
  PD_EVENT_KIND_TONE[e?.tag ?? ''] ?? e?.tone ?? 'accent';
export const eventColor = (e: { tag?: string; tone?: PdTone }): string =>
  toneColor(eventTone(e));
