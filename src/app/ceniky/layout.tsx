import type { Metadata } from 'next';
import { pageMeta } from '@/lib/site';

// Stránka je klientská komponenta, takže metadata nejde exportovat z ní.
// Bez tohohle layoutu dědila canonical '/' z root layoutu, tedy všech pět
// výpisových stránek se Googlu hlásilo jako homepage.
export const metadata: Metadata = pageMeta({
  title: 'Ceník členství a plánů',
  description:
    'Přehled členství pro coworkery a plánů pro provozovatele coworkingových prostor na COWORKINGS.cz.',
  path: '/ceniky',
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
