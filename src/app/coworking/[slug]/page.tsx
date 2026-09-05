import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { coworkingsData } from '@/lib/data/coworkings';
import { prisma } from '@/lib/prisma';
import { PDCoworkingDetail, type PDDetailCoworking } from '@/components/paper-diary/PDCoworkingDetail';

// Server-side renderování — DB overrides musí být live
export const dynamic = 'force-dynamic';

interface CoworkingDetailPageProps {
  params: { slug: string };
}

export async function generateStaticParams() {
  return coworkingsData.map((coworking) => ({ slug: coworking.slug }));
}

/**
 * Resolve a URL slug to the internal coworkingSlug.
 * Returns null if neither original nor custom slug matches.
 * Returns { internalSlug, redirectTo } if a redirect is needed.
 * Also carries the CoworkingEdit overrides (single DB query for slug + data).
 * Wrapped in React cache() so generateMetadata + page share one resolution.
 */
const resolvePublicSlug = cache(async (urlSlug: string): Promise<{
  internalSlug: string;
  effectiveSlug: string;
  redirectTo?: string;
  overrides: Record<string, any> | null;
} | null> => {
  // 1. Direct original slug
  const staticMatch = coworkingsData.find((c) => c.slug === urlSlug);
  if (staticMatch) {
    try {
      const edit = (await prisma.coworkingEdit.findUnique({
        where: { coworkingSlug: urlSlug },
        select: { coworkingSlug: true, customSlug: true, data: true } as any,
      })) as any;
      const overrides = (edit?.data as Record<string, any>) ?? null;
      if (edit?.customSlug && edit.customSlug !== urlSlug) {
        return { internalSlug: urlSlug, effectiveSlug: edit.customSlug, redirectTo: edit.customSlug, overrides };
      }
      return { internalSlug: urlSlug, effectiveSlug: urlSlug, overrides };
    } catch {}
    return { internalSlug: urlSlug, effectiveSlug: urlSlug, overrides: null };
  }

  // 2. customSlug match
  try {
    const byCustom = (await prisma.coworkingEdit.findFirst({
      where: { customSlug: urlSlug } as any,
      select: { coworkingSlug: true, customSlug: true, data: true } as any,
    })) as any;
    if (byCustom) {
      return {
        internalSlug: byCustom.coworkingSlug,
        effectiveSlug: urlSlug,
        overrides: (byCustom.data as Record<string, any>) ?? null,
      };
    }
  } catch {}

  // 3. SlugRedirect table
  try {
    const redir = (await prisma.$queryRawUnsafe(
      `SELECT "toSlug" FROM "SlugRedirect" WHERE "fromSlug" = $1 LIMIT 1`,
      urlSlug
    )) as { toSlug: string }[];
    if (redir.length > 0) {
      return { internalSlug: urlSlug, effectiveSlug: redir[0].toSlug, redirectTo: redir[0].toSlug, overrides: null };
    }
  } catch {}

  return null;
});

function mergeWithOverrides(internalSlug: string, overrides: Record<string, any> | null): any | null {
  const base = coworkingsData.find((cw) => cw.slug === internalSlug);
  if (!base) return null;
  return overrides && Object.keys(overrides).length > 0 ? { ...base, ...overrides } : base;
}

export async function generateMetadata({ params }: CoworkingDetailPageProps): Promise<Metadata> {
  const resolved = await resolvePublicSlug(params.slug);
  if (!resolved || resolved.redirectTo) return {};

  const merged = mergeWithOverrides(resolved.internalSlug, resolved.overrides);
  if (!merged || merged.deleted || merged.isActive === false) return {};

  const rawDescription: string = (merged.description || merged.shortDescription || '')
    .replace(/\s+/g, ' ')
    .trim();
  const description = rawDescription
    ? (rawDescription.length > 155 ? `${rawDescription.slice(0, 152).trimEnd()}…` : rawDescription)
    : `Coworking ${merged.name} — ${merged.city}. Ceny, vybavení, kontakt a otevírací doba na COWORKINGS.cz.`;

  return {
    title: `${merged.name} — coworking ${merged.city} | COWORKINGS.cz`,
    description,
    alternates: {
      canonical: `/coworking/${resolved.effectiveSlug}`,
    },
  };
}

export default async function CoworkingDetailPage({ params }: CoworkingDetailPageProps) {
  const resolved = await resolvePublicSlug(params.slug);
  if (!resolved) notFound();
  if (resolved.redirectTo) permanentRedirect(`/coworking/${resolved.redirectTo}`);

  const merged = mergeWithOverrides(resolved.internalSlug, resolved.overrides);
  if (!merged) notFound();

  if (merged.deleted) notFound();
  if (merged.isActive === false) notFound();

  const cw: PDDetailCoworking = {
    name: merged.name,
    slug: merged.slug,
    city: merged.city,
    address: merged.address ?? null,
    zipCode: merged.zipCode ?? null,
    phone: merged.phone ?? null,
    email: merged.email ?? null,
    website: merged.website ?? null,
    shortDescription: merged.shortDescription ?? null,
    description: merged.description ?? null,
    accessWarning: merged.accessWarning ?? null,
    isVerified: !!merged.isVerified,
    isFeatured: !!merged.isFeatured,
    capacity: merged.capacity ?? null,
    areaM2: merged.areaM2 ?? null,
    amenities: merged.amenities ?? [],
    photos: merged.photos ?? [],
    prices: merged.prices ?? undefined,
    openingHours: merged.openingHours ?? undefined,
    location: merged.location ?? undefined,
  };

  return <PDCoworkingDetail cw={cw} />;
}
