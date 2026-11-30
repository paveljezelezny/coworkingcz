import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { sendVerificationEmail } from '@/lib/email';
import { getRequestIp } from '@/lib/invite';
import { hashIp } from '@/lib/invite-server';

export const runtime = 'nodejs'; // hashIp (crypto.createHash) potřebuje Node runtime

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().email().max(254),
  // Strop 200 drží i validatePassword v auth-tokens.ts; bez něj jde bcryptu
  // poslat megabajtové heslo.
  password: z.string().min(8).max(200),
});

// Rate limit: max 5 registrací z jedné IP za 60 minut - stejný strop jako
// u veřejného /api/invitations. Bez něj může kdokoli bombardovat cizí
// schránky verifikačními maily z naší domény a nafukovat tabulku User.
//
// Slot se rezervuje hned při kontrole, ne až po bcryptu a user.create. Zápis
// až na konci by znamenal check-then-act: paralelní dávka requestů z jedné
// adresy by prošla kontrolou celá najednou, protože než by se první z nich
// započítal, uplynou desítky až stovky ms. Při chybě validace se slot vrací.
//
// Počítadlo žije v paměti instance, protože User nemá sloupec pro hash IP
// a schéma v téhle opravě neměníme. Serverless instance se mezi requesty
// recykluje, takže dávku z jedné adresy to zachytí, ale po studeném startu
// se okno vynuluje. Durable varianta = pole `registerIpHash` na modelu User
// (+ index) nebo rate limit na Vercel Firewall.
const REGISTER_WINDOW_MS = 60 * 60 * 1000;
const REGISTER_MAX_PER_IP = 5;
const REGISTER_TRACKER_MAX = 5000; // strop proti růstu paměti, stejně jako u přihlášení v auth.ts
const registerHits = new Map<string, number[]>();

/**
 * Zahodí záznamy mimo okno. Když je i potom klíčů přes strop (klient rotující
 * IPv6 prefixy), odstřihne nejdéle nepoužité - jinak mapa roste bez omezení.
 */
function pruneRegisterHits(now: number): void {
  const stale: string[] = [];
  registerHits.forEach((times, key) => {
    const fresh = times.filter((t) => now - t < REGISTER_WINDOW_MS);
    if (fresh.length === 0) stale.push(key);
    else registerHits.set(key, fresh);
  });
  stale.forEach((key) => registerHits.delete(key));

  let excess = registerHits.size - REGISTER_TRACKER_MAX;
  if (excess <= 0) return;

  // Pozor na pořadí mazání. Klíč, který už limit vyčerpal, má nejstarší
  // lastSeen, takže čistá LRU by obětovala právě jeho a nálet z tisíců adres
  // by si tím limit sám odemkl. Proto dva průchody, stejně jako v src/lib/auth.ts:
  // nejdřív padají klíče, které žádný limit nedrží, teprve pak ty vyčerpané.
  const byAge: Array<{ key: string; lastSeen: number; full: boolean }> = [];
  registerHits.forEach((times, key) => {
    byAge.push({
      key,
      lastSeen: times[times.length - 1] ?? 0,
      full: times.length >= REGISTER_MAX_PER_IP,
    });
  });
  byAge.sort((a, b) => a.lastSeen - b.lastSeen);

  for (const item of byAge) {
    if (excess <= 0) break;
    if (item.full) continue;
    registerHits.delete(item.key);
    excess -= 1;
  }
  for (const item of byAge) {
    if (excess <= 0) break;
    if (registerHits.delete(item.key)) excess -= 1;
  }
}

/**
 * Rezervuje slot pro tuhle IP. Vrátí čas rezervace, nebo null když je okno plné.
 * Rezervace musí proběhnout před asynchronní prací, viz komentář u konstant.
 */
function reserveRegisterSlot(ipHash: string): number | null {
  const now = Date.now();
  pruneRegisterHits(now);
  const times = registerHits.get(ipHash) ?? [];
  if (times.length >= REGISTER_MAX_PER_IP) return null;
  registerHits.set(ipHash, [...times, now]);
  return now;
}

/** Vrátí rezervovaný slot zpátky - registrace se nekonala. */
function releaseRegisterSlot(ipHash: string, reservedAt: number): void {
  const times = registerHits.get(ipHash);
  if (!times) return;
  const idx = times.indexOf(reservedAt);
  if (idx === -1) return;
  const rest = [...times.slice(0, idx), ...times.slice(idx + 1)];
  if (rest.length === 0) registerHits.delete(ipHash);
  else registerHits.set(ipHash, rest);
}

export async function POST(req: NextRequest) {
  // Bez ipHash (chybí hlavička, typicky lokál) limit přeskakujeme - nechceme
  // sčítat všechny neznámé adresy dohromady. Stejně to řeší /api/invitations.
  const ipHash = hashIp(getRequestIp(req));
  let reservedAt: number | null = null;
  if (ipHash) {
    reservedAt = reserveRegisterSlot(ipHash);
    if (reservedAt === null) {
      return NextResponse.json(
        { error: 'Příliš mnoho registrací z této adresy. Zkus to prosím za hodinu.' },
        { status: 429 }
      );
    }
  }

  try {
    const body = await req.json();
    const { name, email: rawEmail, password } = registerSchema.parse(body);
    const email = rawEmail.trim().toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      // Žádný účet ani mail nevznikl, slot patří zpátky do okna.
      if (ipHash && reservedAt !== null) releaseRegisterSlot(ipHash, reservedAt);
      return NextResponse.json({ error: 'Tento email je již registrován' }, { status: 400 });
    }

    const hashed = await bcrypt.hash(password, 12);

    // Roli si klient nevybírá - coworking_admin se stává až přes schválený claim
    const user = await prisma.user.create({
      data: { name, email, password: hashed, role: 'coworker' },
      select: { id: true, email: true, name: true, role: true },
    });

    // Slot pro tuhle IP je už rezervovaný z kontroly nahoře, nic dalšího se nepočítá.

    // Generate email verification token (valid 24 hours)
    const token = randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // Store in VerificationToken table (NextAuth standard)
    await prisma.verificationToken.create({
      data: { identifier: email, token, expires },
    });

    // Build verification URL - Resend posílá link odsud
    const baseUrl = process.env.NEXTAUTH_URL ?? 'https://coworkings.cz';
    const verifyUrl = `${baseUrl}/api/auth/verify-email?token=${token}`;

    // Pošli verifikační mail. Selhání nesmí shodit registraci (token v DB je, user
    // si může vyžádat resend přes /prihlaseni/zapomenute-heslo nebo support).
    try {
      await sendVerificationEmail({
        to: email,
        replyTo: process.env.RESEND_REPLY_TO,
        props: { name, email, verifyUrl },
      });
    } catch (mailErr) {
      console.warn('[register] verification mail failed', mailErr);
    }

    return NextResponse.json({
      success: true,
      user,
      pendingVerification: true,
      // Return URL only in dev for testing; in prod the link goes via email
      ...(process.env.NODE_ENV === 'development' ? { verifyUrl } : {}),
    });
  } catch (err: any) {
    if (err.name === 'ZodError') {
      // Neplatná data = nic nevzniklo, slot vracíme.
      if (ipHash && reservedAt !== null) releaseRegisterSlot(ipHash, reservedAt);
      return NextResponse.json({ error: 'Neplatná data', details: err.errors }, { status: 400 });
    }
    // Ostatní chyby slot nevracejí - uživatel už mohl vzniknout a spadnout
    // až následný krok, takže takový pokus do okna počítáme.
    console.error('Register error:', err);
    return NextResponse.json({ error: 'Chyba serveru' }, { status: 500 });
  }
}
