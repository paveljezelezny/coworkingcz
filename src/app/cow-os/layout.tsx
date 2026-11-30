import type { Metadata } from 'next';
import { pageMeta } from '@/lib/site';

export const metadata: Metadata = pageMeta({
  title: 'COW.OS - operační systém pro váš coworking',
  description:
    'Správa členů, fakturace s QR platbou a přehled o provozu. COW.OS je nástroj pro provozovatele coworkingů.',
  path: '/cow-os',
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
