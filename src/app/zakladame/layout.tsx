// Pre-landing má vlastní layout - bez PDNav a PDFooter.
// ChromeGate /zakladame nezná, takže by spadla na legacy Navbar/Footer.
// Tento layout to vyřazuje a renderuje čistý paper-diary kabát.

import type { Metadata } from 'next';
import { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'COWORKINGS.cz - připravujeme spuštění',
  description:
    'Katalog coworkingů v České republice se chystá. Nech nám e-mail a pošleme ti pozvánku dříve než ostatním.',
  // Pre-landing se nikdy neindexuje. Před spuštěním na něj brána posílá
  // roboty ze všech adres katalogu: kdyby byl indexovatelný, Google by si pod
  // doménou zapamatoval čekací stránku místo katalogu. Po spuštění ho
  // middleware přesměruje na homepage, takže noindex už nikdo neuvidí a nic
  // se ručně neodstraňuje. "follow" je schválně: odkazy na právní stránky.
  robots: { index: false, follow: true },
};

export default function ZakladameLayout({ children }: { children: ReactNode }) {
  return <div className="pd-body min-h-screen">{children}</div>;
}
