import type { Metadata } from 'next';
import { pageMeta } from '@/lib/site';

// Stránka je klientská komponenta, takže metadata nejde exportovat z ní.
// Bez tohohle layoutu dědila canonical '/' z root layoutu, tedy všech pět
// výpisových stránek se Googlu hlásilo jako homepage.
export const metadata: Metadata = pageMeta({
  title: 'Marketplace: nabídky a poptávky',
  description:
    'Nabídky a poptávky z komunity coworkerů. Spolupráce, zakázky a služby mezi lidmi z coworkingů.',
  path: '/marketplace',
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
