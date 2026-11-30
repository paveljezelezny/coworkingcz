import { isValidEmail } from '@/lib/invite';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { randomBytes } from 'crypto';
import { sendTransferInviteEmail } from '@/lib/email';

/**
 * GET /api/coworkings/[slug]/transfer - get pending transfer for this coworking
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { slug: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Nepřihlášen' }, { status: 401 });
  }

  const userId = (session.user as Record<string, unknown>).id as string;
  const slug = params.slug;

  // Must own this coworking
  const claim = await prisma.coworkingClaim.findFirst({
    where: { userId, coworkingSlug: slug, status: 'approved' },
  });

  if (!claim) {
    return NextResponse.json({ error: 'Nemáte oprávnění' }, { status: 403 });
  }

  // Find pending transfer
  const transfer = await prisma.coworkingTransfer.findFirst({
    where: { coworkingSlug: slug, fromUserId: userId, status: 'pending' },
  });

  return NextResponse.json({ transfer: transfer || null });
}

/**
 * POST /api/coworkings/[slug]/transfer - create a transfer request
 * Body: { toEmail: string, message?: string }
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { slug: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Nepřihlášen' }, { status: 401 });
  }

  const userId = (session.user as Record<string, unknown>).id as string;
  const slug = params.slug;

  // Must own this coworking
  const claim = await prisma.coworkingClaim.findFirst({
    where: { userId, coworkingSlug: slug, status: 'approved' },
  });

  if (!claim) {
    return NextResponse.json({ error: 'Nemáte oprávnění' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const { toEmail, message } = body;

  if (!toEmail || typeof toEmail !== 'string' || !isValidEmail(toEmail.trim())) {
    return NextResponse.json({ error: 'Zadejte platný email' }, { status: 400 });
  }
  // Zpráva jde do mailu z naší domény na cizí adresu, proto strop na délku.
  if (message !== undefined && message !== null && (typeof message !== 'string' || message.length > 500)) {
    return NextResponse.json({ error: 'Zpráva může mít nejvýš 500 znaků' }, { status: 400 });
  }
  // Nejvýš 5 pozvánek na převod za 24 hodin na jeden coworking. Zrušit a poslat
  // znovu šlo donekonečna, takže se tím daly rozesílat maily komukoli.
  const recentTransfers = await prisma.coworkingTransfer.count({
    where: { coworkingSlug: slug, createdAt: { gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
  });
  if (recentTransfers >= 5) {
    return NextResponse.json({ error: 'Příliš mnoho žádostí o převod. Zkuste to zítra.' }, { status: 429 });
  }

  // Cannot transfer to yourself
  if (toEmail.trim().toLowerCase() === session.user.email.toLowerCase()) {
    return NextResponse.json({ error: 'Nemůžete převést sami na sebe' }, { status: 400 });
  }

  // Check for existing pending transfer
  const existing = await prisma.coworkingTransfer.findFirst({
    where: { coworkingSlug: slug, fromUserId: userId, status: 'pending' },
  });

  if (existing) {
    return NextResponse.json({ error: 'Již existuje čekající žádost o převod' }, { status: 409 });
  }

  // Create transfer with token
  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  const transfer = await prisma.coworkingTransfer.create({
    data: {
      coworkingSlug: slug,
      fromUserId: userId,
      toEmail: toEmail.trim().toLowerCase(),
      token,
      status: 'pending',
      message: message || null,
      expiresAt,
    },
  });

  // Note: acceptUrl se vrací jen autorizovanému odesílateli v response.
  // Nelogovat - token v Vercel lozích = security leak.
  const acceptUrl = `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/api/auth/accept-transfer?token=${token}`;

  // Poslat příjemci accept link e-mailem (fire-and-safe - selhání neshodí response)
  await sendTransferInviteEmail({
    to: toEmail.trim().toLowerCase(),
    props: {
      coworkingName: claim.coworkingName || slug,
      fromName: session.user.name || session.user.email,
      acceptUrl,
      expiresDays: 7,
      message: typeof message === 'string' && message.trim() ? message.trim() : undefined,
    },
  });

  return NextResponse.json({ transfer, acceptUrl }, { status: 201 });
}

/**
 * DELETE /api/coworkings/[slug]/transfer - cancel a pending transfer
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: { slug: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Nepřihlášen' }, { status: 401 });
  }

  const userId = (session.user as Record<string, unknown>).id as string;
  const slug = params.slug;

  // Find and cancel pending transfer
  const transfer = await prisma.coworkingTransfer.findFirst({
    where: { coworkingSlug: slug, fromUserId: userId, status: 'pending' },
  });

  if (!transfer) {
    return NextResponse.json({ error: 'Žádná čekající žádost nenalezena' }, { status: 404 });
  }

  await prisma.coworkingTransfer.update({
    where: { id: transfer.id },
    data: { status: 'cancelled' },
  });

  return NextResponse.json({ success: true });
}
