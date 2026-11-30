import type { Metadata } from 'next';
import { pageMeta } from '@/lib/site';

// Stránka je klientská komponenta, takže metadata nejde exportovat z ní.
// Bez tohohle layoutu dědila canonical '/' z root layoutu, tedy všech pět
// výpisových stránek se Googlu hlásilo jako homepage.
export const metadata: Metadata = pageMeta({
  title: 'Mapa coworkingů v ČR',
  description:
    'Mapa coworkingových prostor v České republice. Najdi coworking podle města a projdi si jeho adresu, vybavení a ceník.',
  path: '/mapa',
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
