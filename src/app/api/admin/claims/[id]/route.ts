import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { randomUUID } from 'crypto';
import { sendClaimDecisionEmail } from '@/lib/email';
import { coworkingsData } from '@/lib/data/coworkings';

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://www.coworkings.cz';

function isSuperAdmin(session: any) {
  return session?.user?.role === 'super_admin';
}

async function logAudit(claimId: string, action: string, actorUserId: string | null, fromStatus: string | null, toStatus: string | null, note?: string) {
  try {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ClaimAuditLog" ("id", "claimId", "action", "actorUserId", "fromStatus", "toStatus", "note", "createdAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      randomUUID(),
      claimId,
      action,
      actorUserId,
      fromStatus,
      toStatus,
      note ?? null,
      new Date(),
    );
  } catch (err) {
    console.error('[audit] insert failed:', (err as Error).message);
  }
}

/** Výsledek schvalovací transakce - zamítnutí musí projít ven i s HTTP kódem. */
type ApproveOutcome =
  | { ok: true; transferredAwayClaimIds: string[] }
  | { ok: false; status: number; error: string };

// PATCH /api/admin/claims/[id] - approve, reject, or accept a transfer
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!isSuperAdmin(session)) {
    return NextResponse.json({ error: 'Přístup odmítnut' }, { status: 403 });
  }

  const actorId = (session as any)?.user?.id as string | undefined;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Neplatné tělo požadavku' }, { status: 400 });
  }
  const action = body?.action as string; // 'approve' | 'reject' | 'accept_transfer'
  const note = (body?.note as string | undefined) || undefined;

  if (action !== 'approve' && action !== 'reject' && action !== 'accept_transfer') {
    return NextResponse.json({ error: 'Neplatná akce' }, { status: 400 });
  }

  const claim = await prisma.coworkingClaim.findUnique({
    where: { id: params.id },
    include: { user: { select: { email: true, name: true } } },
  });
  if (!claim) {
    return NextResponse.json({ error: 'Žádost nenalezena' }, { status: 404 });
  }

  const fromStatus = claim.status;
  const coworkingName =
    coworkingsData.find((cw) => cw.slug === claim.coworkingSlug)?.name ?? claim.coworkingSlug;

  // REJECT
  if (action === 'reject') {
    await prisma.coworkingClaim.update({
      where: { id: params.id },
      data: { status: 'rejected' },
    });
    await logAudit(claim.id, 'rejected', actorId ?? null, fromStatus, 'rejected', note);
    if (claim.user?.email) {
      await sendClaimDecisionEmail({
        to: claim.user.email,
        props: {
          name: claim.user.name,
          coworkingName,
          approved: false,
          actionUrl: `${APP_URL}/spravce/coworkingy`,
        },
      });
    }
    return NextResponse.json({ success: true, status: 'rejected' });
  }

  // APPROVE - pro běžné claimy (status pending → approved)
  // ACCEPT_TRANSFER - pro transfer requesty (transfer_pending → approved + převod ownership)
  if (action === 'accept_transfer' && fromStatus !== 'transfer_pending') {
    return NextResponse.json({ error: 'Tato žádost není žádost o převod' }, { status: 400 });
  }

  // Všechny zápisy v jedné transakci: schválení, převod CoworkingEdit, odstavení
  // předchozího vlastníka i role musí projít všechny, nebo žádný (stejně jako
  // accept-transfer). Do té samé transakce patří i čtení claimu a kontrola
  // existujícího vlastníka - mimo ni projdou dvě souběžná schválení oba kontrolou
  // (TOCTOU) a coworking skončí se dvěma vlastníky.
  // Audit log a e-mail jdou až po commitu, ne mezi zápisy.
  // Explicitní timeout: ~8 dotazů za sebou, Prisma default 5 s je přes pooler těsný.
  let outcome: ApproveOutcome;

  try {
    outcome = await prisma.$transaction(async (tx): Promise<ApproveOutcome> => {
      const transferredAway: string[] = [];

      // Zámek na všechny claimy toho coworkingu: druhé souběžné schválení počká
      // na commit prvního a teprve pak čte, takže už nového vlastníka vidí.
      await tx.$queryRawUnsafe(
        `SELECT "id" FROM "CoworkingClaim" WHERE "coworkingSlug" = $1 FOR UPDATE`,
        claim.coworkingSlug,
      );

      // Čtení až pod zámkem - stav z doby před transakcí už nemusí platit.
      // userId ani coworkingSlug se u claimu nemění, kontroluje se tedy status.
      const current = await tx.coworkingClaim.findUnique({
        where: { id: params.id },
        select: { status: true },
      });
      if (!current) {
        return { ok: false, status: 404, error: 'Žádost nenalezena' };
      }
      if (action === 'accept_transfer' && current.status !== 'transfer_pending') {
        return { ok: false, status: 409, error: 'Žádost o převod už byla mezitím vyřízena.' };
      }

      // Běžný approve nesmí vytvořit druhého vlastníka - když už existuje approved
      // claim jiného uživatele, musí jít o převod (accept_transfer).
      if (action === 'approve') {
        const existingOwner = await tx.coworkingClaim.findFirst({
          where: {
            coworkingSlug: claim.coworkingSlug,
            status: 'approved',
            NOT: { userId: claim.userId },
          },
          select: { id: true },
        });
        if (existingOwner) {
          return {
            ok: false,
            status: 409,
            error: 'Coworking už má schváleného správce. Použijte převod vlastnictví (accept_transfer).',
          };
        }
      }

      // Mark approved
      await tx.coworkingClaim.update({
        where: { id: params.id },
        data: { status: 'approved' },
      });

      // Create or transfer CoworkingEdit ownership
      await tx.coworkingEdit.upsert({
        where: { coworkingSlug: claim.coworkingSlug },
        create: {
          coworkingSlug: claim.coworkingSlug,
          userId: claim.userId,
          data: {},
        },
        update: {
          userId: claim.userId,
        },
      });

      // Pokud šlo o transfer, předchozí ownera markovat jako 'rejected' nebo specifickým statusem.
      // (Předchozí approved claim na stejném slug, ale jiný userId)
      if (action === 'accept_transfer') {
        const previousOwnerClaims = await tx.coworkingClaim.findMany({
          where: {
            coworkingSlug: claim.coworkingSlug,
            status: 'approved',
            NOT: { userId: claim.userId },
          },
        });
        for (const prev of previousOwnerClaims) {
          await tx.coworkingClaim.update({
            where: { id: prev.id },
            data: { status: 'rejected' }, // ztratil ownership přes transfer
          });
          transferredAway.push(prev.id);
        }

        // Předchozí vlastník, kterému nezbyl žádný coworking, už není správce
        // (accept-transfer dělá totéž - role se nesmí rozejít podle cesty převodu)
        const previousOwnerIds = Array.from(
          new Set(previousOwnerClaims.map((prev) => prev.userId)),
        );
        for (const previousOwnerId of previousOwnerIds) {
          if (previousOwnerId === claim.userId) continue;
          const stillOwns = await tx.coworkingClaim.count({
            where: { userId: previousOwnerId, status: 'approved' },
          });
          if (stillOwns > 0) continue;
          const previousOwner = await tx.user.findUnique({
            where: { id: previousOwnerId },
            select: { role: true },
          });
          if (previousOwner?.role === 'coworking_admin') {
            await tx.user.update({
              where: { id: previousOwnerId },
              data: { role: 'coworker' },
            });
          }
        }
      }

      // Upgrade user role to coworking_admin (only if not already super_admin)
      const user = await tx.user.findUnique({
        where: { id: claim.userId },
        select: { role: true },
      });
      if (user && user.role !== 'super_admin') {
        await tx.user.update({
          where: { id: claim.userId },
          data: { role: 'coworking_admin' },
        });
      }

      return { ok: true, transferredAwayClaimIds: transferredAway };
    }, { timeout: 10000 });
  } catch (err) {
    console.error('[claims] schválení se nepodařilo uložit:', err);
    return NextResponse.json({ error: 'Schválení se nepodařilo uložit' }, { status: 500 });
  }

  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }

  for (const previousClaimId of outcome.transferredAwayClaimIds) {
    await logAudit(
      previousClaimId,
      'transferred_away',
      actorId ?? null,
      'approved',
      'rejected',
      `Převedeno na ${claim.userId}`,
    );
  }

  await logAudit(
    claim.id,
    action === 'accept_transfer' ? 'transfer_approved' : 'approved',
    actorId ?? null,
    fromStatus,
    'approved',
    note,
  );

  if (claim.user?.email) {
    await sendClaimDecisionEmail({
      to: claim.user.email,
      props: {
        name: claim.user.name,
        coworkingName,
        approved: true,
        actionUrl: `${APP_URL}/spravce/${claim.coworkingSlug}`,
      },
    });
  }

  return NextResponse.json({
    success: true,
    status: 'approved',
    redirectTo: `/spravce/${claim.coworkingSlug}`,
  });
}
