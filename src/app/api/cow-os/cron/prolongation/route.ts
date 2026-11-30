import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { ensureCowOsTables } from '@/lib/cow-os/ensure-tables';
import { generateSpayd, czechAccountToIban } from '@/lib/cow-os/spayd';
import { sendInvoiceIssuedEmail, sendInvoiceReminderEmail } from '@/lib/email';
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
      // endDate might be null if member was created before this fix - fallback to nextRenewalDate
      const currentEndDate = member.endDate
        ? new Date(member.endDate as string)
        : member.nextRenewalDate
          ? new Date(member.nextRenewalDate as string)
          : new Date();

      try {
        // Fetch plan
        const planResult = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
          `SELECT * FROM "CowOsMembershipPlan" WHERE "id" = $1 AND "coworkingSlug" = $2`,
          planId,
          coworkingSlug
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
          // Claim invoice number atomically (UPDATE … RETURNING - no read-compute-write race)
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
          // RETURNING vrací už inkrementovanou hodnotu - číslo této faktury je o 1 nižší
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

          // $13::jsonb - "items" je JSONB, driver posílá řetězec jako text a bez přetypování
          // by INSERT spadl na "column items is of type jsonb but expression is of type text".
          await tx.$executeRawUnsafe(
            `INSERT INTO "CowOsInvoice"
             ("id", "coworkingSlug", "memberId", "invoiceNumber", "issueDate", "dueDate",
              "status", "subtotal", "taxRate", "taxAmount", "total", "currency", "items",
              "supplierName", "supplierIco", "supplierDic", "supplierAddress",
              "recipientName", "recipientIco", "recipientAddress",
              "bankAccount", "iban", "variableSymbol", "qrPaymentCode", "notes", "createdAt")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26)`,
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
            // "recipientAddress" je nullable a CowOsMember žádnou adresu nemá - necháváme prázdné.
            // (Dřív se sem plnil member.company, což je název firmy, ne adresa.)
            null,
            // "bankAccount" je v DDL TEXT NOT NULL - při prázdném profilu posíláme prázdný řetězec, ne null.
            (billing.bankAccount as string | null) || '',
            iban || null,
            variableSymbol,
            spaydString || null,
            `Auto-renewal invoice for ${planName}`,
            now
          );

          // Update member dates - až po úspěšném INSERTu faktury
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

        // Notify member by email - až PO commitu transakce. Fire-and-forget - never block the cron loop.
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

    // 2. Faktury po splatnosti: překlopit do 'overdue' a poslat jednu upomínku.
    //    Překlopí se jen faktury ve stavu 'issued', takže další běh už je nevybere
    //    a člen dostane upomínku právě jednou, ne každý den.
    //    Maily se odesílají JEŠTĚ PŘED returnem - po odeslání odpovědi může Vercel funkci
    //    zmrazit a nedokončený promise by zanikl. Když upomínka neodejde, vracíme fakturu
    //    zpátky do 'issued', aby ji další běh zkusil znovu.
    let markedOverdue = 0;
    const reminderErrors: { invoiceId: string; error: string }[] = [];
    const stepErrors: string[] = [];
    try {
      const overdueRows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `UPDATE "CowOsInvoice"
         SET "status" = 'overdue'
         WHERE "status" = 'issued' AND "dueDate" < NOW()
         RETURNING "id", "coworkingSlug", "memberId", "invoiceNumber", "total", "dueDate"`
      );

      // Příjemci se dohledávají sekvenčně (DB), vlastní maily se pak pošlou po dávkách.
      const pending: { invoiceId: string; send: () => Promise<void> }[] = [];

      for (const inv of overdueRows) {
        const invoiceId = inv.id as string;

        let memberRes: Record<string, unknown>[] = [];
        try {
          memberRes = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
            `SELECT m."email", m."name",
                    COALESCE(ce."data"->>'name', m."coworkingSlug") as "coworkingName"
             FROM "CowOsMember" m
             LEFT JOIN "CoworkingEdit" ce ON ce."coworkingSlug" = m."coworkingSlug"
             WHERE m."id" = $1`,
            inv.memberId
          );
        } catch (err) {
          // Dočasná chyba DB: stav 'overdue' zůstává (po splatnosti opravdu je),
          // jen se nepodařilo dohledat příjemce upomínky. Jde to do chyb běhu.
          reminderErrors.push({
            invoiceId,
            error: (err as Error).message || 'Načtení člena faktury selhalo',
          });
          continue;
        }

        const memberEmail = memberRes[0]?.email as string | undefined;
        if (!memberEmail) {
          // Člen k faktuře neexistuje - opakování by nepomohlo, stav 'overdue' zůstává
          // a chyba se propíše do odpovědi.
          reminderErrors.push({
            invoiceId,
            error: 'Člen faktury nenalezen, upomínku nelze poslat',
          });
          continue;
        }

        const due = new Date(inv.dueDate as string);
        const daysOverdue = Math.max(
          1,
          Math.floor((Date.now() - due.getTime()) / (24 * 60 * 60 * 1000))
        );
        const props = {
          coworkingName:
            (memberRes[0]?.coworkingName as string) || (inv.coworkingSlug as string),
          memberName: (memberRes[0]?.name as string) || 'kolego',
          invoiceNumber: inv.invoiceNumber as string,
          total: Number(inv.total),
          daysOverdue,
          invoiceUrl: `${publicAppUrl()}/profil/cow-os/doklad/${invoiceId}`,
        };

        pending.push({
          invoiceId,
          send: async () => {
            const res = await sendInvoiceReminderEmail({ to: memberEmail, props });
            if (!res.success) {
              throw new Error(res.error || 'Upomínku se nepodařilo odeslat');
            }
          },
        });
      }

      // Maily posíláme po dávkách a čekáme na ně. Bez await by se funkce na
      // Vercelu po odeslání odpovědi mohla zmrazit a visící promise zanikne.
      // Dávka po 2 kusech s pauzou: Resend má na základním tarifu 2 req/s,
      // jinak většina upomínek skončí na 429.
      const BATCH = 2;
      for (let i = 0; i < pending.length; i += BATCH) {
        const batch = pending.slice(i, i + BATCH);
        const results = await Promise.allSettled(batch.map((p) => p.send()));
        results.forEach((res, j) => {
          if (res.status === 'rejected') {
            reminderErrors.push({
              invoiceId: batch[j].invoiceId,
              error: (res.reason as Error)?.message || 'Unknown error',
            });
          }
        });
        if (i + BATCH < pending.length) {
          await new Promise((r) => setTimeout(r, 1100));
        }
      }

      // Stav po splatnosti NEVRACÍME zpátky na issued, i když upomínka neodešla.
      // Faktura po splatnosti je po splatnosti bez ohledu na doručení mailu, a
      // vracením stavu by se filtr "Po splatnosti" i počítadlo na dashboardu
      // držely trvale na nule, dokud odesílání zlobí. Neodeslané upomínky jdou
      // do reminderErrors a do návratového kódu.
      markedOverdue = overdueRows.length;
    } catch (error) {
      console.error('Cron overdue step error:', error);
      stepErrors.push(
        `Krok faktur po splatnosti selhal: ${(error as Error).message || 'Unknown error'}`
      );
    }

    // 3. Expire members whose membership ended and who don't auto-renew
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
      stepErrors.push(
        `Krok expirace členství selhal: ${(error as Error).message || 'Unknown error'}`
      );
    }

    // 500 při jakékoli chybě - Vercel bere každou 2xx jako úspěšný běh, takže tichý
    // výpadek by z monitoringu nešlo poznat. Detaily jsou v těle odpovědi.
    const hasErrors =
      errors.length > 0 || reminderErrors.length > 0 || stepErrors.length > 0;
    return NextResponse.json(
      {
        processed: processed.length,
        invoicesGenerated: invoicesGenerated.length,
        markedOverdue,
        expired,
        errors,
        reminderErrors,
        stepErrors,
      },
      { status: hasErrors ? 500 : 200 }
    );
  } catch (error) {
    console.error('Cron prolongation error:', error);
    return NextResponse.json({ error: 'Chyba při běhu prolongace' }, { status: 500 });
  }
}

// Vercel Cron Jobs invoke endpoints via GET - alias to POST so the same handler runs.
export const GET = POST;
