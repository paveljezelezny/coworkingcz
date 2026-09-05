import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { ensureCowOsTables } from '@/lib/cow-os/ensure-tables';
import { generateSpayd, czechAccountToIban } from '@/lib/cow-os/spayd';
import { sendInvoiceIssuedEmail } from '@/lib/email';
import { randomUUID } from 'crypto';

function publicAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'https://coworkings.cz';
}

/**
 * Daily prolongation engine for auto-renewing members.
 * Secured by checking Authorization: Bearer {CRON_SECRET} header OR super_admin session.
 */
export async function POST(req: NextRequest) {
  try {
    // Check authentication: either CRON_SECRET header or super_admin session
    const authHeader = req.headers.get('Authorization');
    const cronSecret = process.env.CRON_SECRET;

    if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
      // Valid cron secret
    } else {
      // Check session
      const session = await getServerSession(authOptions);
      const role = (session?.user as Record<string, unknown>)?.role as string | undefined;
      if (role !== 'super_admin') {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    await ensureCowOsTables();

    const processed: string[] = [];
    const invoicesGenerated: string[] = [];
    const errors: { memberId: string; error: string }[] = [];

    // 1. Find all auto-renewing members due for renewal
    const members = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT m.* FROM "CowOsMember" m
       WHERE m."autoRenew" = true
       AND m."nextRenewalDate" <= NOW()
       AND m."status" = 'active'`
    );

    for (const member of members) {
      const memberId = member.id as string;
      const coworkingSlug = member.coworkingSlug as string;
      const planId = member.planId as string;
      // endDate might be null if member was created before this fix — fallback to nextRenewalDate
      const currentEndDate = member.endDate
        ? new Date(member.endDate as string)
        : member.nextRenewalDate
          ? new Date(member.nextRenewalDate as string)
          : new Date();

      try {
        // Fetch plan
        const planResult = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
          `SELECT * FROM "CowOsMembershipPlan" WHERE "id" = $1`,
          planId
        );

        if (planResult.length === 0) {
          throw new Error('Plan not found');
        }

        const plan = planResult[0];
        const planName = plan.name as string;
        const billingInterval = plan.billingInterval as string;
        const basePrice = plan.basePrice as number;

        // Fetch billing profile
        const billingResult = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
          `SELECT * FROM "CowOsBillingProfile" WHERE "coworkingSlug" = $1`,
          coworkingSlug
        );

        if (billingResult.length === 0) {
          throw new Error('Billing profile not found');
        }

        const billing = billingResult[0];

        // Calculate new dates
        const newEndDate = new Date(currentEndDate);
        if (billingInterval === 'yearly') {
          newEndDate.setFullYear(newEndDate.getFullYear() + 1);
        } else {
          // Default: monthly (30 days)
          newEndDate.setDate(newEndDate.getDate() + 30);
        }
        const newNextRenewalDate = new Date(newEndDate);
        const now = new Date();

        // Generate invoice
        const invoiceItems = [
          {
            description: `Členství: ${planName} (${billingInterval === 'yearly' ? 'roční' : 'měsíční'})`,
            quantity: 1,
            unitPrice: basePrice,
          },
        ];

        const subtotal = basePrice;
        const taxRate = (billing.isVatPayer as boolean) ? 0.21 : 0;
        const taxAmount = subtotal * taxRate;
        const total = subtotal + taxAmount;

        const invoicePrefix = billing.invoicePrefix as string;
        const year = new Date().getFullYear();

        // Convert bank account to IBAN if needed
        let iban = billing.iban as string | null;
        if (!iban && billing.bankAccount) {
          iban = czechAccountToIban(billing.bankAccount as string) || '';
        }

        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + 14);

        const invoiceId = randomUUID();
        const issueDate = new Date();

        // Atomicky v jedné transakci: claim čísla faktury → INSERT faktury → obnova člena.
        // Člen se nesmí obnovit bez vystavené faktury (jinak tichá díra v příjmech).
        const { invoiceNumber, variableSymbol } = await prisma.$transaction(async (tx) => {
          // Claim invoice number atomically (UPDATE … RETURNING — no read-compute-write race)
          const claimRows = await tx.$queryRawUnsafe<{ nextInvoiceNumber: number }[]>(
            `UPDATE "CowOsBillingProfile"
             SET "nextInvoiceNumber" = "nextInvoiceNumber" + 1
             WHERE "coworkingSlug" = $1
             RETURNING "nextInvoiceNumber"`,
            coworkingSlug
          );
          if (claimRows.length === 0) {
            throw new Error('Billing profile not found');
          }
          // RETURNING vrací už inkrementovanou hodnotu — číslo této faktury je o 1 nižší
          const invoiceSeq = Number(claimRows[0].nextInvoiceNumber) - 1;
          const invoiceNumber = `${invoicePrefix}-${String(invoiceSeq).padStart(3, '0')}`;
          const variableSymbol = `${year}${String(invoiceSeq).padStart(3, '0')}`;

          // Generate SPAYD QR code
          const spaydString = iban
            ? generateSpayd({
                iban,
                amount: total,
                currency: 'CZK',
                variableSymbol,
                message: invoiceNumber,
                dueDate,
                recipientName: (billing.companyName as string).substring(0, 35),
              })
            : '';

          await tx.$executeRawUnsafe(
            `INSERT INTO "CowOsInvoice"
             ("id", "coworkingSlug", "memberId", "invoiceNumber", "issueDate", "dueDate",
              "status", "subtotal", "taxRate", "taxAmount", "total", "currency", "items",
              "supplierName", "supplierIco", "supplierDic", "supplierAddress",
              "recipientName", "recipientIco", "recipientAddress",
              "bankAccount", "iban", "variableSymbol", "qrPaymentCode", "notes", "createdAt")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25)`,
            invoiceId,
            coworkingSlug,
            memberId,
            invoiceNumber,
            issueDate,
            dueDate,
            'issued',
            subtotal,
            taxRate,
            taxAmount,
            total,
            'CZK',
            JSON.stringify(invoiceItems),
            billing.companyName,
            billing.ico,
            billing.dic,
            billing.address,
            member.name,
            member.ico || null,
            member.company || null,
            billing.bankAccount || null,
            iban || null,
            variableSymbol,
            spaydString || null,
            `Auto-renewal invoice for ${planName}`,
            now
          );

          // Update member dates — až po úspěšném INSERTu faktury
          await tx.$executeRawUnsafe(
            `UPDATE "CowOsMember"
             SET "endDate" = $1, "nextRenewalDate" = $2, "updatedAt" = $3
             WHERE "id" = $4`,
            newEndDate,
            newNextRenewalDate,
            now,
            memberId
          );

          return { invoiceNumber, variableSymbol };
        });

        processed.push(memberId);
        invoicesGenerated.push(invoiceId);

        // Notify member by email — až PO commitu transakce. Fire-and-forget — never block the cron loop.
        const memberEmail = member.email as string | undefined;
        const memberName = member.name as string | undefined;
        if (memberEmail) {
          // Best-effort coworking display name lookup
          const ceRow = await prisma.$queryRawUnsafe<{ name: string | null }[]>(
            `SELECT "data"->>'name' as name FROM "CoworkingEdit" WHERE "coworkingSlug" = $1`,
            coworkingSlug
          ).catch(() => [] as { name: string | null }[]);
          const coworkingName = ceRow[0]?.name || coworkingSlug;
          sendInvoiceIssuedEmail({
            to: memberEmail,
            props: {
              coworkingName,
              memberName: memberName || 'kolego',
              invoiceNumber,
              total,
              dueDate,
              invoiceUrl: `${publicAppUrl()}/profil/cow-os/doklad/${invoiceId}`,
              variableSymbol,
              iban: iban || undefined,
            },
          }).catch(() => { /* logged inside */ });
        }
      } catch (error) {
        console.error(`Error processing member ${memberId}:`, error);
        errors.push({
          memberId,
          error: (error as Error).message || 'Unknown error',
        });
      }
    }

    // 2. Expire members whose membership ended and who don't auto-renew
    let expired = 0;
    try {
      expired = await prisma.$executeRawUnsafe(
        `UPDATE "CowOsMember"
         SET "status" = 'expired', "updatedAt" = NOW()
         WHERE "autoRenew" = false
         AND "status" = 'active'
         AND "endDate" < NOW()`
      );
    } catch (error) {
      console.error('Cron expiration step error:', error);
    }

    return NextResponse.json({
      processed: processed.length,
      invoicesGenerated: invoicesGenerated.length,
      expired,
      errors,
    });
  } catch (error) {
    console.error('Cron prolongation error:', error);
    return NextResponse.json({ error: 'Chyba při běhu prolongace' }, { status: 500 });
  }
}

// Vercel Cron Jobs invoke endpoints via GET — alias to POST so the same handler runs.
export const GET = POST;
