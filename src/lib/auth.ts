import { NextAuthOptions } from 'next-auth';
import { PrismaAdapter } from '@auth/prisma-adapter';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { createHash } from 'crypto';
import { prisma } from './prisma';

// E-maily, které dostanou roli super_admin automaticky při přihlášení
const SUPER_ADMIN_EMAILS = ['pavel@pracovna.cz'];

// Od tohoto data je ověření e-mailu povinné. Starší (legacy) účty vznikly v době,
// kdy se e-mail neověřoval - ty pustíme dál, pokud po nich nezůstal žádný
// verification token. Až se u nich emailVerified doplní ručně, výjimka může pryč.
const VERIFICATION_ENFORCED_SINCE = new Date('2026-11-03T00:00:00.000Z');

// ── Brute-force ochrana přihlášení heslem ───────────────────────────────────
// Počítadlo neúspěšných pokusů žije jen v paměti jedné instance. Na Vercelu běží
// instancí víc a po uspání se paměť vyprázdní, takže to NENÍ spolehlivý zámek -
// je to první bariéra, stejně jako 250ms zdržení v /api/invitations/unlock.
// Tvrdý limit patří na Vercel Firewall nad /api/auth/callback/credentials.
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // okno 15 minut
const LOGIN_MAX_PER_IP = 10;            // max. neúspěchů na dvojici e-mail+IP
const LOGIN_MAX_PER_EMAIL = 50;         // max. neúspěchů na účet ze všech IP dohromady
const LOGIN_TRACKER_MAX = 5000;         // strop proti růstu paměti, na každé počítadlo

type FailEntry = { count: number; firstAt: number };

/**
 * Dvě počítadla, protože jedno vždycky někde teče:
 *
 *  - byPair (e-mail + IP, strop 10) je úzké. Kdyby stálo samo, zamkne útočník
 *    cizí účet na 15 minut a podle odlišné odpovědi zjistí, že účet existuje.
 *  - byEmail (jen e-mail, strop 50) je široké. Kdyby stálo samo, útočník s
 *    poolem adres nebo IPv6 prefixem dostane 10 pokusů na každou adresu, tedy
 *    prakticky neomezeně na jeden konkrétní účet, super_admina nevyjímaje.
 *
 * Teprve spolu dávají smysl: běžný uživatel na jedné lince narazí na desítku,
 * distribuovaný útok na jeden účet narazí na padesátku.
 *
 * Pořád je to jen zpomalovač, ne zámek: mapa žije v paměti jedné instance a na
 * Vercelu jich běží víc, takže skutečný strop patří na Vercel Firewall nad
 * /api/auth/callback/credentials. Je to bod v LAUNCH_TODO.md.
 */
const failedByPair = new Map<string, FailEntry>();
const failedByEmail = new Map<string, FailEntry>();

/** První hodnota hlavičky; next-auth je do authorize dává jako prostý objekt. */
function headerValue(headers: Record<string, any> | undefined, name: string): string {
  const raw = headers?.[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' ? value : '';
}

/**
 * IP volajícího. x-real-ip nastavuje Vercel sám, kdežto do x-forwarded-for umí
 * klient svoji hodnotu předsadit, takže se na něj spoléháme až jako na druhý
 * zdroj. I tak platí, že IP se dá měnit, proto druhé počítadlo na e-mail.
 */
function loginIp(headers: Record<string, any> | undefined): string | null {
  const real = headerValue(headers, 'x-real-ip').trim();
  if (real) return real;
  const forwarded = headerValue(headers, 'x-forwarded-for').split(',')[0].trim();
  return forwarded || null;
}

function loginKey(email: string, ip: string | null): string {
  return `${email}|${ip ?? 'unknown'}`;
}

/**
 * Zahodí záznamy mimo okno a při přetečení stropu uvolní místo.
 * Celou mapu mazat nesmíme: pár tisíc pokusů na neexistující e-maily (u nich
 * se bcrypt vůbec nespouští, jsou skoro zadarmo) by smazalo i právě běžící
 * zámky. Proto se obětují nejdřív záznamy, které žádný zámek nedrží, a teprve
 * když ani to nestačí, padají zamčené od nejstaršího.
 */
function prune(map: Map<string, FailEntry>, limit: number, now: number): void {
  map.forEach((entry, key) => {
    if (now - entry.firstAt > LOGIN_WINDOW_MS) map.delete(key);
  });
  if (map.size <= LOGIN_TRACKER_MAX) return;

  const keys = Array.from(map.keys());
  let over = map.size - LOGIN_TRACKER_MAX;

  for (let i = 0; i < keys.length && over > 0; i++) {
    const entry = map.get(keys[i]);
    if (entry && entry.count < limit) {
      map.delete(keys[i]);
      over -= 1;
    }
  }
  for (let i = 0; i < keys.length && over > 0; i++) {
    if (map.delete(keys[i])) over -= 1;
  }
}

function isLocked(map: Map<string, FailEntry>, key: string, limit: number, now: number): boolean {
  prune(map, limit, now);
  const entry = map.get(key);
  return !!entry && entry.count >= limit;
}

function note(map: Map<string, FailEntry>, key: string, now: number): void {
  const entry = map.get(key);
  if (!entry || now - entry.firstAt > LOGIN_WINDOW_MS) {
    map.set(key, { count: 1, firstAt: now });
    return;
  }
  entry.count += 1;
}

/** Zamčený je ten, kdo narazil aspoň na jedno z obou počítadel. */
function isLoginLocked(email: string, key: string): boolean {
  const now = Date.now();
  const pair = isLocked(failedByPair, key, LOGIN_MAX_PER_IP, now);
  const mail = isLocked(failedByEmail, email, LOGIN_MAX_PER_EMAIL, now);
  return pair || mail;
}

/** Neúspěšný pokus se počítá do obou. */
function noteFailedLogin(email: string, key: string): void {
  const now = Date.now();
  note(failedByPair, key, now);
  note(failedByEmail, email, now);
}

/** Úspěšné přihlášení nuluje obě počítadla. */
function clearFailedLogins(email: string, key: string): void {
  failedByPair.delete(key);
  failedByEmail.delete(email);
}



/**
 * Otisk hesla ukládaný do JWT. Po resetu nebo změně hesla se hash v DB změní,
 * otisk ve starém tokenu přestane sedět a token padá - reset hesla tím odhlásí
 * i ostatní zařízení. Účty bez hesla (jen Google) mají 'none'.
 * Pozn.: odhlásí to i zařízení, na kterém se heslo zrovna měnilo, proto
 * ChangePasswordCard po úspěšné změně odhlásí uživatele sám a na /prihlaseni
 * mu to vysvětlí - jinak by ho to vyhodilo bez jediné hlášky.
 */
function passwordFingerprint(passwordHash: string | null): string {
  if (!passwordHash) return 'none';
  return createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);
}

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma) as any,
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    }),
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Heslo', type: 'password' },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) return null;

        const email = credentials.email.trim().toLowerCase();
        const key = loginKey(email, loginIp(req?.headers));

        // Po LOGIN_MAX_FAILS neúspěších v okně už heslo ani nezkoušíme.
        // Vracíme null, tedy navenek úplně stejnou odpověď jako při špatném
        // hesle - vlastní chybový kód by prozradil, že účet existuje.
        if (isLoginLocked(email, key)) {
          return null;
        }

        const user = await prisma.user.findUnique({ where: { email } });

        if (!user || !user.password) {
          noteFailedLogin(email, key);
          return null;
        }

        const isValid = await bcrypt.compare(credentials.password, user.password);
        if (!isValid) {
          noteFailedLogin(email, key);
          return null;
        }

        clearFailedLogins(email, key);

        // Neověřený e-mail = žádné přihlášení. Dřív se blokovalo jen po dobu
        // platnosti tokenu (24 h), takže stačilo den počkat a ověření se obešlo.
        // Výjimku mají jen legacy účty: vznikly před VERIFICATION_ENFORCED_SINCE
        // a nikdy po nich nezůstal verification token.
        // Cesta zpátky pro neověřené: "Zapomenuté heslo" - reset přes mailbox
        // nastaví emailVerified (viz /api/auth/reset-password).
        if (!user.emailVerified) {
          if (user.createdAt >= VERIFICATION_ENFORCED_SINCE) {
            throw new Error('EMAIL_NOT_VERIFIED');
          }
          const everHadToken = await prisma.verificationToken.findFirst({
            where: { identifier: user.email ?? '' },
            select: { token: true },
          });
          if (everHadToken) {
            throw new Error('EMAIL_NOT_VERIFIED');
          }
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role,
        };
      },
    }),
  ],
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 dní
  },
  events: {
    // Automaticky nastaví super_admin roli a řeší auto-membership při každém přihlášení
    async signIn({ user }) {
      if (!user.id) return;

      // 1. Super admin role pro definované e-maily
      if (user.email && SUPER_ADMIN_EMAILS.includes(user.email)) {
        await prisma.user.update({
          where: { email: user.email },
          data: { role: 'super_admin' },
        });
      }

      // 2. Auto-membership pro vlastníky coworkingů
      // Pokud má uživatel schválený claim a nemá placené členství → dostane roční zdarma
      try {
        const claim = await prisma.coworkingClaim.findFirst({
          where: { userId: user.id, status: 'approved' },
        });

        if (claim) {
          const profile = await prisma.coworkerProfile.findUnique({
            where: { userId: user.id },
            select: { membershipTier: true, membershipEnd: true },
          });

          const hasPaidMembership =
            profile?.membershipTier &&
            profile.membershipTier !== 'free' &&
            profile.membershipEnd &&
            new Date(profile.membershipEnd) > new Date();

          if (!hasPaidMembership) {
            // Vlastník bez aktivního placenéh membership → dej mu roční tier
            const now = new Date();
            const end = new Date(now);
            end.setFullYear(end.getFullYear() + 1);

            await prisma.coworkerProfile.upsert({
              where: { userId: user.id },
              create: {
                userId: user.id,
                membershipTier: 'yearly',
                membershipStart: now,
                membershipEnd: end,
                // Profil zakládáme my, ne uživatel - do veřejného katalogu
                // coworkerů ho nedáváme bez jeho vědomí (opt-in v /profil).
                isPublic: false,
              },
              update: {
                membershipTier: 'yearly',
                membershipStart: now,
                membershipEnd: end,
              },
            });
          }
        }
      } catch {
        // Neblokovat přihlášení kvůli chybě v auto-membership
      }
    },
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as any).role ?? 'coworker';
      }
      // Refresh role z DB při každém JWT refresh
      if (token.id) {
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: { role: true, password: true },
        });

        // Výjimka z tohoto callbacku = NextAuth zahodí session cookie
        // (core/routes/session.js: JWT_SESSION_ERROR → sessionStore.clean()),
        // takže je to náš způsob, jak uživatele odhlásit.
        if (!dbUser) {
          throw new Error('USER_GONE');
        }
        token.role = dbUser.role;

        // Session je čistě JWT, bez serverového záznamu. Otisk hesla je jediná
        // vazba na DB, kterou jde zneplatnit - po resetu i změně hesla sedět
        // přestane a všechny starší tokeny padnou.
        const fingerprint = passwordFingerprint(dbUser.password);
        if (token.pwfp === undefined) {
          // Token vydaný před zavedením otisku - jen doplníme, nikoho nevyhazujeme
          token.pwfp = fingerprint;
        } else if (token.pwfp !== fingerprint) {
          throw new Error('PASSWORD_CHANGED');
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id as string;
        (session.user as any).role = token.role as string;
      }
      return session;
    },
  },
  pages: {
    signIn: '/prihlaseni',
    error: '/prihlaseni',
  },
  secret: process.env.NEXTAUTH_SECRET,
};
