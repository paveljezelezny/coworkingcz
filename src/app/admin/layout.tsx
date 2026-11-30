import { PDAdminLayout, type PDAdminNavItem } from '@/components/paper-diary/PDAdminLayout';

// „Přidat coworking" tady schválně není. Zakládání nových coworkingů není
// hotové (endpoint pro vytvoření neexistuje a katalog se skládá ze statických
// dat), takže /admin/pridat už jen vysvětluje, jak to zatím chodí. Nevodíme
// tam lidi z navigace - položku vrátíme, až funkce bude.
const NAV: PDAdminNavItem[] = [
  { href: '/admin',           label: 'Dashboard',  icon: '📊', exact: true },
  { href: '/admin/uzivatele', label: 'Uživatelé',  icon: '👥' },
  { href: '/admin/pozvanky',  label: 'Pozvánky',   icon: '✉️' },
  { href: '/admin/zadosti',   label: 'Žádosti',    icon: '📨' },
  { href: '/admin/eventy',    label: 'Eventy',     icon: '📅' },
  { href: '/admin/inzeraty',  label: 'Inzeráty',   icon: '🏷️' },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <PDAdminLayout
      drawerLabel="šuplík super admin"
      sectionTitle="Super Admin Panel"
      sectionSubtitle="Správa celé platformy COWORKINGS.cz"
      navItems={NAV}
    >
      {children}
    </PDAdminLayout>
  );
}
