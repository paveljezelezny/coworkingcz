import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyCowOsOwner, verifyAuthenticated } from '@/lib/cow-os/auth';
import { ensureCowOsTables } from '@/lib/cow-os/ensure-tables';
import { generateSpayd, czechAccountToIban } from '@/lib/cow-os/spayd';
import { sendInvoiceIssuedEmail } from '@/lib/email';
import { randomUUID } from 'crypto';

function publicAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'https://coworkings.cz';
}

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug');
  const member = req.nextUrl.searchParams.get('member');
  const status = req.nextUrl.searchParams.get('status');
  const page = parseInt(req.nextUrl.searchParams.get('page') || '1', 10);
  const limit = parseInt(req.nextUrl.searchParams.get('limit') || '50', 10);

  try {
    await ensureCowOsTables();
    let whereClause = '';
    const params: unknown[] = [];

    if (member === 'true') {
      // Coworker view: must be authenticated, show only their invoices
      const auth = await verifyAuthenticated();
      if (!auth.authorized) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }

      whereClause = `WHERE m."userId" = $1`;
      params.push(auth.userId);

      if (status) {
        whereClause += ` AND i."status" = $${params.length + 1}`;
        params.push(status);
      }

      // Count total
      const countResult = await prisma.$queryRawUnsafe<{ count: string }[]>(
        `SELECT COUNT(*)::int as count FROM "CowOsInvoice" i
         JOIN "CowOsMember" m ON i."memberId" = m."id"
         ${whereClause}`,
        ...params
      );
      const total = countResult.length > 0 ? Number(countResult[0].count) : 0;

      // Fetch invoices with pagination
      const offset = (page - 1) * limit;
      const invoices = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT i.*,
                m."name" as "memberName",
                m."email" as "memberEmail"
         FROM "CowOsInvoice" i
         JOIN "CowOsMember" m ON i."memberId" = m."id"
         ${whereClause}
         ORDER BY i."issueDate" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        ...params,
        limit,
        offset
      );

      const pages = Math.ceil(total / limit);
      return NextResponse.json({
        invoices,
        total,
        page,
        limit,
        pages,
      });
    } else {
      // Owner view: require verifyCowOsOwner with slug
      const auth = await verifyCowOsOwner(slug);
      if (!auth.authorized) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }

      whereClause = `WHERE i."coworkingSlug" = $1`;
      params.push(auth.coworkingSlug);

      if (status) {
        whereClause += ` AND i."status" = $${params.length + 1}`;
        params.push(status);
      }

      // Count total
      const countResult = await prisma.$queryRawUnsafe<{ count: string }[]>(
        `SELECT COUNT(*) as count FROM "CowOsInvoice" i ${whereClause}`,
        ...params
      );
      const total = countResult.length > 0 ? Number(countResult[0].count) : 0;

      // Fetch invoices with pagination
      const offset = (page - 1) * limit;
      const invoices = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT i.*,
                m."name" as "memberName",
                m."email" as "memberEmail"
         FROM "CowOsInvoice" i
         JOIN "CowOsMember" m ON i."memberId" = m."id"
         ${whereClause}
         ORDER BY i."issueDate" DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        ...params,
        limit,
        offset
      );

      const pages = Math.ceil(total / limit);
      return NextResponse.json({
        invoices,
        total,
        page,
        limit,
        pages,
      });
    }
  } catch (error) {
    console.error('GET invoices error:', error);
    return NextResponse.json({ error: 'Chyba při načítání faktur' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug');
  const auth = await verifyCowOsOwner(slug);

  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { memberId, items, notes = '' } = body;

    if (!memberId) {
      return NextResponse.json({ error: 'Chybí memberId' }, { status: 400 });
    }

    // Fetch member
    const memberResult = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT * FROM "CowOsMember" WHERE "id" = $1 AND "coworkingSlug" = $2`,
      memberId,
      auth.coworkingSlug
    );

    if (memberResult.length === 0) {
      return NextResponse.json({ error: 'Člen nenalezen' }, { status: 404 });
    }

    const member = memberResult[0];

    // Block invoicing for cancelled or expired members
    const memberStatus = member.status as string;
    if (memberStatus === 'cancelled' || memberStatus === 'expired') {
      return NextResponse.json(
        { error: `Nelze vystavit fakturu pro člena se stavem "${memberStatus}". Nejdřív ho znovu aktivujte.` },
        { status: 400 }
      );
    }

    // Fetch billing profile
    const billingResult = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT * FROM "CowOsBillingProfile" WHERE "coworkingSlug" = $1`,
      auth.coworkingSlug
    );

    if (billingResult.length === 0) {
      return NextResponse.json(
        { error: 'Nejprve vyplňte fakturační údaje' },
        { status: 400 }
      );
    }

    const billing = billingResult[0];

    // Determine items
    let invoiceItems = items;
    if (!items || items.length === 0) {
      // Auto-generate from member's plan
      const planResult = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT * FROM "CowOsMembershipPlan" WHERE "id" = $1 AND "coworkingSlug" = $2`,
        member.planId,
        auth.coworkingSlug
      );

      if (planResult.length === 0) {
        return NextResponse.json({ error: 'Plán člena nenalezen' }, { status: 404 });
      }

      const plan = planResult[0];
      const planName = plan.name as string;
      const billingInterval = plan.billingInterval as string;
      const basePrice = plan.basePrice as number;

      invoiceItems = [
        {
          description: `Členství: ${planName} (${billingInterval === 'yearly' ? 'roční' : 'měsíční'})`,
          quantity: 1,
          unitPrice: basePrice,
        },
      ];
    }

    // Calculate totals
    const subtotal = invoiceItems.reduce((sum: number, item: any) => sum + (item.quantity * item.unitPrice), 0);
    const taxRate = (billing.isVatPayer as boolean) ? 0.21 : 0;
    const taxAmount = subtotal * taxRate;
    const total = subtotal + taxAmount;

    // Všechno, co se může podělat, spočítat ještě PŘED claimem čísla - ať chyba,
    // která s číslováním nesouvisí, nespotřebuje pořadové číslo.
    let iban = billing.iban as string | null;
    if (!iban && billing.bankAccount) {
      iban = czechAccountToIban(billing.bankAccount as string) || '';
    }
    // Příjemce platby v QR kódu je coworking (dodavatel), ne člen
    const spaydRecipientName = String(billing.companyName ?? '').substring(0, 35);

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 14);

    const invoicePrefix = billing.invoicePrefix as string;
    const year = new Date().getFullYear();

    const id = randomUUID();
    const now = new Date();
    const issueDate = new Date();

    // Claim čísla faktury a INSERT v jedné transakci (stejně jako cron prolongace).
    // Když INSERT spadne, rollback vrátí i číslo - v číselné řadě nevzniká mezera.
    const claimed = await prisma.$transaction(async (tx) => {
      // Claim invoice number atomically (single UPDATE … RETURNING - no read-compute-write race)
      const claimRows = await tx.$queryRawUnsafe<{ nextInvoiceNumber: number }[]>(
        `UPDATE "CowOsBillingProfile"
         SET "nextInvoiceNumber" = "nextInvoiceNumber" + 1
         WHERE "coworkingSlug" = $1
         RETURNING "nextInvoiceNumber"`,
        auth.coworkingSlug
      );
      if (claimRows.length === 0) {
        return null;
      }

      // RETURNING vrací už inkrementovanou hodnotu - číslo této faktury je o 1 nižší (default 1 → první faktura 001)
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
            recipientName: spaydRecipientName,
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
        id,
        auth.coworkingSlug,
        memberId,
        invoiceNumber,
        issueDate,
        dueDate,
        'draft',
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
        notes,
        now
      );

      return { invoiceNumber, variableSymbol };
    });

    if (!claimed) {
      return NextResponse.json(
        { error: 'Nejprve vyplňte fakturační údaje' },
        { status: 400 }
      );
    }

    // Fetch and return the created invoice
    const result = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT * FROM "CowOsInvoice" WHERE "id" = $1`,
      id
    );

    const invoice = result.length > 0 ? result[0] : null;
    return NextResponse.json(invoice, { status: 201 });
  } catch (error) {
    console.error('POST invoice error:', error);
    return NextResponse.json({ error: 'Chyba při vytváření faktury' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug');
  const auth = await verifyCowOsOwner(slug);

  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { id, status, paidDate } = body;

    if (!id || !status) {
      return NextResponse.json({ error: 'Chybí id nebo status' }, { status: 400 });
    }

    // Fetch current invoice
    const invoiceResult = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT * FROM "CowOsInvoice" WHERE "id" = $1 AND "coworkingSlug" = $2`,
      id,
      auth.coworkingSlug
    );

    if (invoiceResult.length === 0) {
      return NextResponse.json({ error: 'Faktura nenalezena' }, { status: 404 });
    }

    const invoice = invoiceResult[0];
    const currentStatus = invoice.status as string;

    // Validate status transitions
    // Do 'overdue' překlápí faktury cron prolongace, ručně musí jít stav nastavit taky
    const validTransitions: { [key: string]: string[] } = {
      draft: ['issued'],
      issued: ['paid', 'cancelled', 'overdue'],
      overdue: ['paid', 'cancelled'],
    };

    if (!validTransitions[currentStatus]?.includes(status)) {
      return NextResponse.json(
        { error: `Nelze převést ze ${currentStatus} na ${status}` },
        { status: 400 }
      );
    }

    const now = new Date();

    // CowOsInvoice has no updatedAt - just update status and optionally paidDate
    if (status === 'paid') {
      const pd = paidDate ? new Date(paidDate) : now;
      await prisma.$executeRawUnsafe(
        `UPDATE "CowOsInvoice" SET "status" = $1, "paidDate" = $2 WHERE "id" = $3 AND "coworkingSlug" = $4`,
        status, pd, id, auth.coworkingSlug
      );
    } else {
      await prisma.$executeRawUnsafe(
        `UPDATE "CowOsInvoice" SET "status" = $1 WHERE "id" = $2 AND "coworkingSlug" = $3`,
        status, id, auth.coworkingSlug
      );
    }

    // Fetch and return the updated invoice
    const result = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT * FROM "CowOsInvoice" WHERE "id" = $1`,
      id
    );

    const updated = result.length > 0 ? result[0] : null;

    // Side effect: when an invoice transitions draft → issued, notify the member by email.
    // Failures are logged inside the email helper and never block the API response.
    if (currentStatus === 'draft' && status === 'issued' && updated) {
      const memberRes = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT m."email", m."name",
                COALESCE(ce."data"->>'name', m."coworkingSlug") as "coworkingName"
         FROM "CowOsMember" m
         LEFT JOIN "CoworkingEdit" ce ON ce."coworkingSlug" = m."coworkingSlug"
         WHERE m."id" = $1`,
        updated.memberId
      );
      const memberEmail = memberRes[0]?.email as string | undefined;
      const memberName = memberRes[0]?.name as string | undefined;
      const coworkingName = (memberRes[0]?.coworkingName as string | undefined) || auth.coworkingSlug || 'Coworking';
      if (memberEmail) {
        sendInvoiceIssuedEmail({
          to: memberEmail,
          props: {
            coworkingName,
            memberName: memberName || 'kolego',
            invoiceNumber: updated.invoiceNumber as string,
            total: Number(updated.total),
            dueDate: new Date(updated.dueDate as string),
            invoiceUrl: `${publicAppUrl()}/profil/cow-os/doklad/${updated.id}`,
            variableSymbol: updated.variableSymbol as string,
            iban: (updated.iban as string) || undefined,
          },
        }).catch(() => { /* logged inside */ });
      }
    }

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error('PUT invoice error:', error);
    return NextResponse.json({ error: 'Chyba při aktualizaci faktury' }, { status: 500 });
  }
}
