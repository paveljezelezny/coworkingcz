import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { PWRESET_PREFIX } from '@/lib/auth-tokens';
import { sendRegistrationWelcomeEmail } from '@/lib/email';

const BASE_URL = process.env.NEXTAUTH_URL ?? 'https://coworkings.cz';

// Registrace i auth-tokens generují token jako 32 bytes v hexu
const TOKEN_FORMAT = /^[a-f0-9]{64}$/;

// GET /api/auth/verify-email?token=XXX
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');

  if (!token) {
    return NextResponse.redirect(`${BASE_URL}/prihlaseni?error=missing-token`);
  }

  // Co nemá tvar našeho tokenu, od nás nikdy nepřišlo - tam hlásíme chybu.
  // Jen tokeny ve správném formátu bereme jako "už použitý odkaz" (viz níž).
  if (!TOKEN_FORMAT.test(token)) {
    return NextResponse.redirect(`${BASE_URL}/prihlaseni?error=invalid-token`);
  }

  try {
    // Find the verification token
    const record = await prisma.verificationToken.findUnique({ where: { token } });

    if (!record) {
      // Token v DB není. Nejčastěji je spotřebovaný (dvojklik, prefetch odkazu
      // mailovým klientem), ale může to být i cokoli vymyšleného nebo token,
      // který z DB zmizel bez ověření. "Ověřeno" proto tvrdit nemůžeme - účet
      // by pak zelenou hlášku vystřídal blokem "Nejprve ověř svůj email".
      // Chyba "zaregistruj se znovu" je taky slepá ulička (registrace na už
      // existující e-mail skončí chybou), takže posíláme neutrální stav.
      return NextResponse.redirect(`${BASE_URL}/prihlaseni?verified=unknown`);
    }

    // Pwreset tokeny patří jinému flow (/api/auth/reset-password) - sem nepatří
    if (record.identifier.startsWith(PWRESET_PREFIX)) {
      return NextResponse.redirect(`${BASE_URL}/prihlaseni?error=invalid-token`);
    }

    if (new Date() > record.expires) {
      // Vypršelý token NEMAŽEME: další klik na stejný odkaz má zase říct
      // "vypršel", ne "ověřeno". Nový token stejně vznikne až po deleteMany
      // na identifier (viz createEmailVerificationToken), takže nic neblokuje.
      return NextResponse.redirect(`${BASE_URL}/prihlaseni?error=token-expired`);
    }

    // Mark user as verified
    const user = await prisma.user.update({
      where: { email: record.identifier },
      data: { emailVerified: new Date() },
      select: { email: true, name: true },
    });

    // Delete the used token
    await prisma.verificationToken.delete({ where: { token } });

    // Welcome mail - selhání nesmí shodit redirect
    try {
      await sendRegistrationWelcomeEmail({
        to: user.email ?? record.identifier,
        replyTo: process.env.RESEND_REPLY_TO,
        props: { name: user.name ?? null, email: user.email ?? record.identifier },
      });
    } catch (mailErr) {
      console.warn('[verify-email] welcome mail failed', mailErr);
    }

    // Redirect to login with success message
    return NextResponse.redirect(`${BASE_URL}/prihlaseni?verified=1`);
  } catch (err) {
    console.error('Email verification error:', err);
    return NextResponse.redirect(`${BASE_URL}/prihlaseni?error=server-error`);
  }
}
