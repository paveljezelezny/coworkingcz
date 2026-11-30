// Fonty Paper Diary, hostované u nás.
//
// Dřív se tahaly z fonts.googleapis.com, takže Google dostal IP adresu každého
// návštěvníka ještě předtím, než se vůbec zobrazila lišta se souhlasem. To je
// přesně ten případ, kvůli kterému padají pokuty za Google Fonts v Evropě.
// next/font stáhne soubory při buildu a servíruje je z naší domény, takže při
// návštěvě webu neodejde na Google žádný požadavek.
//
// Podmnožina latin-ext je povinná, bez ní by čeština přišla o háčky a čárky.

import { Inter, Inter_Tight, Caveat, Quicksand } from 'next/font/google';

export const fontBody = Inter({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-inter',
});

export const fontDisplay = Inter_Tight({
  subsets: ['latin', 'latin-ext'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-inter-tight',
});

export const fontHand = Caveat({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-caveat',
});

export const fontLogo = Quicksand({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-quicksand',
});

/** Třídy s proměnnými, patří na <html>. */
export const FONT_VARIABLES = [
  fontBody.variable,
  fontDisplay.variable,
  fontHand.variable,
  fontLogo.variable,
].join(' ');
