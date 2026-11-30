/**
 * Den zdarma: serverové pomocníky pro API routy (session, coworking, nárok, e-maily).
 * Pravidla a transakce jsou v ./core.ts.
 */
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { hasPaidAccess } from '@/lib/membership';
import { coworkingsData } from '@/lib/data/coworkings';
import { resolveSlug } from '@/lib/cow-os/auth';
import { SITE_URL } from '@/lib/site';
import {
  sendFreeDayBookedEmail,
  sendFreeDayCancelledEmail,
  sendFreeDayCoworkingNoticeEmail,
} from '@/lib/email';
import { checkEntitlement, formatDayCz, isValidDay, tierActiveAt, FreeDayError, FREE_DAY_PROMO_UNTIL_DEFAULT, type Check } from './core';

export interface SessionUser {
  id: string;
  role: string;
  email: string | null;
  name: string | null;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getServerSession(authOptions);
  const u = session?.user as Record<string, unknown> | undefined;
  if (!u?.id) return null;
  return {
    id: String(u.id),
    role: String(u.role ?? 'coworker'),
    email: (u.email as string) ?? null,
    name: (u.name as string) ?? null,
  };
}

/**
 * Konec období zdarma (včetně). Výchozí FREE_DAY_PROMO_UNTIL_DEFAULT (2. 2. 2027),
 * takže funguje bez nastavování. Env FREE_DAY_OPEN_UNTIL=YYYY-MM-DD ho posune,
 * FREE_DAY_OPEN_UNTIL=off vypne.
 */
export function openUntil(): string | null {
  const v = process.env.FREE_DAY_OPEN_UNTIL?.trim();
  if (v === 'off') return null;
  if (v && isValidDay(v)) return v;
  return FREE_DAY_PROMO_UNTIL_DEFAULT;
}

export interface CoworkingRef {
  slug: string; // interní
  publicSlug: string;
  name: string;
  address: string | null;
}

/** URL slug (interní i customSlug) → aktivní coworking, nebo null. */
export async function resolveCoworking(urlSlug: unknown): Promise<CoworkingRef | null> {
  if (typeof urlSlug !== 'string' || !urlSlug || urlSlug.length > 200) return null;
  const resolved = await resolveSlug(urlSlug);
  const slug = resolved?.internalSlug ?? urlSlug;
  const base = coworkingsData.find((c) => c.slug === slug);
  if (!base) return null;
  const edit = await prisma.coworkingEdit.findUnique({ where: { coworkingSlug: slug }, select: { data: true } });
  const data = (edit?.data ?? {}) as Record<string, unknown>;
  if (data.deleted || data.isActive === false || base.isActive === false) return null;
  const name = typeof data.name === 'string' && data.name.trim() ? data.name : base.name;
  const address = typeof data.address === 'string' ? data.address : base.address ?? null;
  const city = typeof data.city === 'string' ? data.city : base.city;
  return {
    slug,
    publicSlug: resolved?.displaySlug ?? slug,
    name,
    address: [address, city].filter(Boolean).join(', ') || null,
  };
}

/** Správce coworkingu = schválený claim, nebo super_admin. */
export async function canManageFreeDay(user: SessionUser, slug: string): Promise<boolean> {
  if (user.role === 'super_admin') return true;
  const claim = await prisma.coworkingClaim.findFirst({
    where: { userId: user.id, coworkingSlug: slug, status: 'approved' },
    select: { id: true },
  });
  return !!claim;
}

export interface MemberContext {
  profileId: string | null;
  paidNow: boolean;
  tierActiveNow: boolean;
  membershipEnd: Date | null;
}

export async function memberContext(userId: string, role: string): Promise<MemberContext> {
  const [paidNow, profile] = await Promise.all([
    hasPaidAccess(userId, role),
    prisma.coworkerProfile.findUnique({
      where: { userId },
      select: { id: true, membershipTier: true, membershipEnd: true },
    }),
  ]);
  const now = new Date();
  return {
    profileId: profile?.id ?? null,
    paidNow,
    tierActiveNow: tierActiveAt(profile?.membershipTier, profile?.membershipEnd, now),
    membershipEnd: profile?.membershipEnd ?? null,
  };
}

export function entitlementFor(ctx: MemberContext | null, day: string): Check {
  return checkEntitlement({
    day,
    loggedIn: !!ctx,
    paidNow: ctx?.paidNow ?? false,
    tierActiveNow: ctx?.tierActiveNow ?? false,
    membershipEnd: ctx?.membershipEnd ?? null,
    openUntil: openUntil(),
  });
}

/**
 * Profil coworkera vzniká až při prvním uložení. Rezervace na něj potřebuje
 * odkaz, takže ho založíme, ale neveřejný: do adresáře coworkerů se nikdo
 * nesmí dostat jen tím, že si rezervoval den zdarma.
 */
export async function ensureProfileId(userId: string): Promise<string> {
  const p = await prisma.coworkerProfile.upsert({
    where: { userId },
    update: {},
    create: { userId, isPublic: false },
    select: { id: true },
  });
  return p.id;
}

/** Nárok člena podle profilu (pro potvrzení na recepci). */
export async function entitlementForProfile(profileId: string, day: string): Promise<Check> {
  const profile = await prisma.coworkerProfile.findUnique({
    where: { id: profileId },
    select: { userId: true, user: { select: { role: true } } },
  });
  if (!profile) return { ok: false, reason: 'not_member', message: 'Člen nenalezen.' };
  const ctx = await memberContext(profile.userId, profile.user.role);
  return entitlementFor(ctx, day);
}

export function errorResponse(e: unknown) {
  if (e instanceof FreeDayError) {
    return Response.json({ error: e.message, code: e.code }, { status: e.status });
  }
  // eslint-disable-next-line no-console
  console.error('[free-day]', e);
  return Response.json({ error: 'Něco se pokazilo, zkuste to prosím znovu.' }, { status: 500 });
}

// ─── E-maily (nikdy nehází, neúspěch jen loguje index.ts) ────────────────────

async function managerEmails(slug: string): Promise<string[]> {
  const claims = await prisma.coworkingClaim.findMany({
    where: { coworkingSlug: slug, status: 'approved' },
    select: { user: { select: { email: true } } },
  });
  return Array.from(new Set(claims.map((c) => c.user.email).filter(Boolean)));
}

export async function notifyBooked(a: { cw: CoworkingRef; day: string; code: string; memberEmail: string | null; memberName: string | null }) {
  const dayLabel = formatDayCz(a.day);
  const coworkingUrl = `${SITE_URL}/coworking/${a.cw.publicSlug}`;
  const jobs: Promise<unknown>[] = [];
  if (a.memberEmail) {
    jobs.push(sendFreeDayBookedEmail({
      to: a.memberEmail,
      props: { memberName: a.memberName, coworkingName: a.cw.name, coworkingAddress: a.cw.address, dayLabel, code: a.code, profileUrl: `${SITE_URL}/profil`, coworkingUrl },
    }));
  }
  for (const to of await managerEmails(a.cw.slug)) {
    jobs.push(sendFreeDayCoworkingNoticeEmail({
      to,
      props: { coworkingName: a.cw.name, memberName: a.memberName, dayLabel, code: a.code, cancelled: false, manageUrl: `${SITE_URL}/spravce/${a.cw.slug}` },
    }));
  }
  await Promise.allSettled(jobs);
}

export async function notifyCancelled(a: { cw: CoworkingRef; day: string; code: string; memberEmail: string | null; memberName: string | null }) {
  const dayLabel = formatDayCz(a.day);
  const coworkingUrl = `${SITE_URL}/coworking/${a.cw.publicSlug}`;
  const jobs: Promise<unknown>[] = [];
  if (a.memberEmail) {
    jobs.push(sendFreeDayCancelledEmail({
      to: a.memberEmail,
      props: { memberName: a.memberName, coworkingName: a.cw.name, coworkingAddress: a.cw.address, dayLabel, profileUrl: `${SITE_URL}/profil`, coworkingUrl },
    }));
  }
  for (const to of await managerEmails(a.cw.slug)) {
    jobs.push(sendFreeDayCoworkingNoticeEmail({
      to,
      props: { coworkingName: a.cw.name, memberName: a.memberName, dayLabel, code: a.code, cancelled: true, manageUrl: `${SITE_URL}/spravce/${a.cw.slug}` },
    }));
  }
  await Promise.allSettled(jobs);
}
