import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ensureCowOsSchema } from '@/lib/cow-os/ensure-tables';

// Temporary endpoint - run once to create COW.OS tables + all indexes.
// GET /api/admin/migrate-indexes
// Requires super_admin session.
// Schéma COW.OS (tabulky, RLS, UNIQUE na číslo faktury) má jedinou definici
// v ensureCowOsSchema a pouští se tady celé, bez early returnu na existující
// tabulce - jinak by se na částečně založené DB chybějící tabulky nedoplnily.
// Tady zůstávají navíc jen indexy ostatních tabulek.

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerSession(authOptions);
  const role = (session?.user as Record<string, unknown>)?.role;
  if (role !== 'super_admin') {
    return NextResponse.json({ error: 'Přístup odmítnut' }, { status: 403 });
  }

  const results: { sql: string; ok: boolean; error?: string }[] = [];

  // Tabulky, jejich RLS i základní indexy má na starosti jediné místo -
  // ensureCowOsSchema. Pouští se celé, aby doplnilo i to, co v DB chybí.
  // V try/catch, protože selhání na úrovni Prisma klienta (nedostupná DB)
  // by jinak místo reportu vrátilo holou 500.
  try {
    for (const r of await ensureCowOsSchema()) {
      results.push({ sql: r.sql.substring(0, 80) + '...', ok: r.ok, error: r.error });
    }
  } catch (err) {
    results.push({ sql: 'ensureCowOsSchema()', ok: false, error: String(err) });
  }

  const statements = [
    // ──────────────────────────────────────────────
    // COW.OS UNIQUE INDEXES
    // ──────────────────────────────────────────────
    `CREATE UNIQUE INDEX IF NOT EXISTS "CowOsSubscription_coworkingSlug_key" ON "CowOsSubscription"("coworkingSlug")`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "CowOsBillingProfile_coworkingSlug_key" ON "CowOsBillingProfile"("coworkingSlug")`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "CowOsMembershipPlan_coworkingSlug_name_key" ON "CowOsMembershipPlan"("coworkingSlug", "name")`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "CowOsMember_coworkingSlug_email_key" ON "CowOsMember"("coworkingSlug", "email")`,
    // Pojistka atomického číslování faktur - schema.prisma i COW.OS DDL ji mají
    `CREATE UNIQUE INDEX IF NOT EXISTS "CowOsInvoice_coworkingSlug_invoiceNumber_key" ON "CowOsInvoice"("coworkingSlug", "invoiceNumber")`,

    // ──────────────────────────────────────────────
    // COW.OS INDEXES
    // ──────────────────────────────────────────────
    `CREATE INDEX IF NOT EXISTS "CowOsSubscription_userId_idx" ON "CowOsSubscription"("userId")`,
    `CREATE INDEX IF NOT EXISTS "CowOsSubscription_status_idx" ON "CowOsSubscription"("status")`,

    `CREATE INDEX IF NOT EXISTS "CowOsMembershipPlan_coworkingSlug_idx" ON "CowOsMembershipPlan"("coworkingSlug")`,
    `CREATE INDEX IF NOT EXISTS "CowOsMembershipPlan_coworkingSlug_isActive_idx" ON "CowOsMembershipPlan"("coworkingSlug", "isActive")`,

    `CREATE INDEX IF NOT EXISTS "CowOsMember_coworkingSlug_idx" ON "CowOsMember"("coworkingSlug")`,
    `CREATE INDEX IF NOT EXISTS "CowOsMember_coworkingSlug_status_idx" ON "CowOsMember"("coworkingSlug", "status")`,
    `CREATE INDEX IF NOT EXISTS "CowOsMember_coworkingSlug_nextRenewalDate_idx" ON "CowOsMember"("coworkingSlug", "nextRenewalDate")`,
    `CREATE INDEX IF NOT EXISTS "CowOsMember_userId_idx" ON "CowOsMember"("userId")`,
    `CREATE INDEX IF NOT EXISTS "CowOsMember_planId_idx" ON "CowOsMember"("planId")`,

    `CREATE INDEX IF NOT EXISTS "CowOsInvoice_coworkingSlug_idx" ON "CowOsInvoice"("coworkingSlug")`,
    `CREATE INDEX IF NOT EXISTS "CowOsInvoice_coworkingSlug_status_idx" ON "CowOsInvoice"("coworkingSlug", "status")`,
    `CREATE INDEX IF NOT EXISTS "CowOsInvoice_memberId_idx" ON "CowOsInvoice"("memberId")`,
    `CREATE INDEX IF NOT EXISTS "CowOsInvoice_dueDate_idx" ON "CowOsInvoice"("dueDate")`,
    `CREATE INDEX IF NOT EXISTS "CowOsInvoice_invoiceNumber_idx" ON "CowOsInvoice"("invoiceNumber")`,

    `CREATE INDEX IF NOT EXISTS "CowOsResource_coworkingSlug_idx" ON "CowOsResource"("coworkingSlug")`,
    `CREATE INDEX IF NOT EXISTS "CowOsResource_coworkingSlug_isActive_idx" ON "CowOsResource"("coworkingSlug", "isActive")`,

    `CREATE INDEX IF NOT EXISTS "CowOsResourceBooking_coworkingSlug_idx" ON "CowOsResourceBooking"("coworkingSlug")`,
    `CREATE INDEX IF NOT EXISTS "CowOsResourceBooking_resourceId_date_idx" ON "CowOsResourceBooking"("resourceId", "date")`,
    `CREATE INDEX IF NOT EXISTS "CowOsResourceBooking_memberId_date_idx" ON "CowOsResourceBooking"("memberId", "date")`,
    `CREATE INDEX IF NOT EXISTS "CowOsResourceBooking_invoiceId_idx" ON "CowOsResourceBooking"("invoiceId")`,

    // ──────────────────────────────────────────────
    // EXISTING TABLE INDEXES (from previous batch)
    // ──────────────────────────────────────────────
    `CREATE INDEX IF NOT EXISTS "Account_userId_idx" ON "Account"("userId")`,
    `CREATE INDEX IF NOT EXISTS "Session_userId_idx" ON "Session"("userId")`,
    `CREATE INDEX IF NOT EXISTS "User_role_idx" ON "User"("role")`,
    `CREATE INDEX IF NOT EXISTS "User_createdAt_idx" ON "User"("createdAt")`,
    `CREATE INDEX IF NOT EXISTS "CoworkerProfile_isPublic_idx" ON "CoworkerProfile"("isPublic")`,
    `CREATE INDEX IF NOT EXISTS "CoworkerProfile_membershipTier_idx" ON "CoworkerProfile"("membershipTier")`,
    `CREATE INDEX IF NOT EXISTS "CoworkerProfile_membershipEnd_idx" ON "CoworkerProfile"("membershipEnd")`,
    `CREATE INDEX IF NOT EXISTS "CoworkerProfile_stripeCustomerId_idx" ON "CoworkerProfile"("stripeCustomerId")`,
    `CREATE INDEX IF NOT EXISTS "CoworkerProfile_homeCoworkingSlug_idx" ON "CoworkerProfile"("homeCoworkingSlug")`,
    `CREATE INDEX IF NOT EXISTS "FreeVisit_profileId_idx" ON "FreeVisit"("profileId")`,
    `CREATE INDEX IF NOT EXISTS "FreeVisit_coworkingSlug_idx" ON "FreeVisit"("coworkingSlug")`,
    `CREATE INDEX IF NOT EXISTS "CoworkingClaim_userId_idx" ON "CoworkingClaim"("userId")`,
    `CREATE INDEX IF NOT EXISTS "CoworkingClaim_status_idx" ON "CoworkingClaim"("status")`,
    `CREATE INDEX IF NOT EXISTS "CoworkingClaim_coworkingSlug_idx" ON "CoworkingClaim"("coworkingSlug")`,
    `CREATE INDEX IF NOT EXISTS "CoworkingEdit_userId_idx" ON "CoworkingEdit"("userId")`,
    `CREATE INDEX IF NOT EXISTS "Event_userId_idx" ON "Event"("userId")`,
    `CREATE INDEX IF NOT EXISTS "Event_coworkingSlug_idx" ON "Event"("coworkingSlug")`,
    `CREATE INDEX IF NOT EXISTS "Event_startDate_idx" ON "Event"("startDate")`,
    `CREATE INDEX IF NOT EXISTS "Event_isFree_idx" ON "Event"("isFree")`,
    `CREATE INDEX IF NOT EXISTS "EventRegistration_userId_idx" ON "EventRegistration"("userId")`,
    `CREATE INDEX IF NOT EXISTS "EventRegistration_eventId_idx" ON "EventRegistration"("eventId")`,
    `CREATE INDEX IF NOT EXISTS "Booking_userId_idx" ON "Booking"("userId")`,
    `CREATE INDEX IF NOT EXISTS "Booking_coworkingSlug_idx" ON "Booking"("coworkingSlug")`,
    `CREATE INDEX IF NOT EXISTS "Booking_status_idx" ON "Booking"("status")`,
    `CREATE INDEX IF NOT EXISTS "Booking_date_idx" ON "Booking"("date")`,
    `CREATE INDEX IF NOT EXISTS "MarketplaceListing_userId_idx" ON "MarketplaceListing"("userId")`,
    `CREATE INDEX IF NOT EXISTS "MarketplaceListing_isActive_idx" ON "MarketplaceListing"("isActive")`,
    `CREATE INDEX IF NOT EXISTS "MarketplaceListing_isActive_createdAt_idx" ON "MarketplaceListing"("isActive","createdAt")`,
    `CREATE INDEX IF NOT EXISTS "MarketplaceListing_category_idx" ON "MarketplaceListing"("category")`,
  ];

  for (const sql of statements) {
    try {
      await prisma.$executeRawUnsafe(sql);
      results.push({ sql: sql.substring(0, 80) + '...', ok: true });
    } catch (err) {
      results.push({ sql: sql.substring(0, 80) + '...', ok: false, error: String(err) });
    }
  }

  const failed = results.filter((r) => !r.ok);
  return NextResponse.json({
    total: results.length,
    ok: results.filter((r) => r.ok).length,
    failed: failed.length,
    errors: failed,
  });
}
