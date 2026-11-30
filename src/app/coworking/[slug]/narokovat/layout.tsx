import type { Metadata } from 'next';

// Služební stránka (formulář), ve vyhledávání nemá co dělat. Bez tohohle
// layoutu by navíc zdědila titulek homepage.
export const metadata: Metadata = {
  title: 'Převzít správu profilu | COWORKINGS.cz',
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
