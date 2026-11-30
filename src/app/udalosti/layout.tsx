import type { Metadata } from 'next';
import { pageMeta } from '@/lib/site';

// Stránka je klientská komponenta, takže metadata nejde exportovat z ní.
// Bez tohohle layoutu dědila canonical '/' z root layoutu, tedy všech pět
// výpisových stránek se Googlu hlásilo jako homepage.
export const metadata: Metadata = pageMeta({
  title: 'Události v coworkinzích',
  description:
    'Workshopy, meetupy a přednášky v českých coworkingových prostorech. Přehled nadcházejících akcí.',
  path: '/udalosti',
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
