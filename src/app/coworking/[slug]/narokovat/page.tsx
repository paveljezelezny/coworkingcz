import { notFound } from 'next/navigation';
import { coworkingsData } from '@/lib/data/coworkings';
import ClaimForm from './ClaimForm';

// Stranka je zamerne server component. Driv to byl 'use client' a importoval
// coworkingsData (152 kB) jen kvuli jednomu vyhledani podle slugu, takze se
// cely katalog posilal do prohlizece kazdemu, kdo otevrel formular.
interface ClaimPageProps {
  params: { slug: string };
}

export default function ClaimPage({ params }: ClaimPageProps) {
  const coworking = coworkingsData.find((c) => c.slug === params.slug);
  if (!coworking) notFound();
  // Zavřený provoz nemá co nárokovat. Bez téhle kontroly se formulář vyrenderuje
  // (detail zavřené coworkingy notFound()uje, ale sem se dá přijít přímo z URL
  // nebo ze starého bookmarku) a uživatel dostane 404 až po odeslání.
  if (coworking.isActive === false) notFound();

  return <ClaimForm slug={params.slug} name={coworking.name} city={coworking.city} />;
}
