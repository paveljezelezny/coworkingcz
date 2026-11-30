// POST /api/auth/resend-verification
// Veřejný endpoint: pošle nový ověřovací odkaz na účet, který ještě není ověřený.
// Vždy vrací 200 OK, ať se z odpovědi nedá poznat, jestli účet existuje.
//
// Bez něj měl člověk s propadlým odkazem (24 h) jedinou cestu ven přes
// "Zapomenuté heslo" a žádná hláška mu to neřekla.

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createEmailVerificationToken, EMAIL_VERIFICATION_TOKEN_HOURS } from '@/lib/auth-tokens';
import { sendVerificationEmail } from '@/lib/email';
import { isValidEmail } from '@/lib/invite';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Mezi dvěma maily na stejnou adresu musí uběhnout aspoň 5 minut.
const COOLDOWN_MINUTES = 5;

export async function POST(req: NextRequest) {
  let body: { email?: unknown };
  try { body = await req.json(); } catch { body = {}; }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: 'Neplatný email' }, { status: 400 });
  }

  const okResponse = NextResponse.json({ ok: true });

  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { name: true, emailVerified: true, password: true },
    });

    // Neexistuje, je už ověřený, nebo se přihlašuje jen přes Google: nic neposíláme.
    if (!user || user.emailVerified || !user.password) return okResponse;

    // Cooldown: VerificationToken nemá createdAt, čas vzniku odvozujeme z expires
    // (stejně jako /api/auth/forgot-password).
    const cooldownThreshold = new Date(
      Date.now() + (EMAIL_VERIFICATION_TOKEN_HOURS * 60 - COOLDOWN_MINUTES) * 60 * 1000
    );
    const recent = await prisma.verificationToken.findFirst({
      where: { identifier: email, expires: { gt: cooldownThreshold } },
      select: { token: true },
    });
    if (recent) return okResponse;

    // Smaže staré tokeny pro tenhle e-mail a založí nový.
    const { token } = await createEmailVerificationToken(email);

    const baseUrl = process.env.NEXTAUTH_URL ?? 'https://coworkings.cz';
    await sendVerificationEmail({
      to: email,
      replyTo: process.env.RESEND_REPLY_TO,
      props: { name: user.name ?? '', email, verifyUrl: `${baseUrl}/api/auth/verify-email?token=${token}` },
    });
  } catch (err) {
    console.error('[resend-verification] failed', err);
  }

  return okResponse;
}
