/**
 * Den zdarma: pravidla a transakce.
 *
 * Soubor je záměrně bez runtime importů (jen `import type`), aby ho šlo
 * testovat přímo přes `node --test` bez bundleru. Databázový klient se
 * předává parametrem. Routy v `src/app/api/free-days/*` ho volají s `prisma`
 * z `@/lib/prisma`, testy s vlastním klientem nad lokální DB.
 *
 * Pravidla (Pavel, 30. 11. 2026):
 * - nárok má jen člen s aktivním placeným členstvím, které platí i v den návštěvy,
 * - coworking musí mít den zdarma zapnutý a volnou denní kapacitu,
 * - člen nejvýš 3 dny zdarma za kalendářní měsíc napříč všemi coworky,
 * - v jednom coworku nejvýš 1x za kalendářní čtvrtletí a 3x za kalendářní rok,
 * - měsíc, čtvrtletí i rok se počítají podle data návštěvy v Europe/Prague.
 *
 * Datum návštěvy je kalendářní den v Praze ("YYYY-MM-DD"). V DB je uložený
 * jako půlnoc UTC toho dne (`visitDate`), takže porovnání dnů je přesné
 * a nezávislé na letním čase.
 */
import type { PrismaClient } from '@prisma/client';

// ─── Konstanty ────────────────────────────────────────────────────────────────

export const FREE_DAY_LIMITS = {
  /** Dny zdarma za kalendářní měsíc napříč všemi coworky. */
  perMonth: 3,
  /** V jednom coworku za kalendářní čtvrtletí. */
  perCoworkingQuarter: 1,
  /** V jednom coworku za kalendářní rok. */
  perCoworkingYear: 3,
  /** Jak daleko dopředu jde rezervovat (dnes + N dní). */
  horizonDays: 14,
  /** Kolik dní po návštěvě může recepce ještě potvrdit příchod. */
  lateCheckInDays: 3,
  /** Strop denní kapacity, kterou může správce nastavit. */
  maxDailyCapacity: 50,
} as const;

export const FREE_DAY_TZ = 'Europe/Prague';

/**
 * Období zdarma (Pavel, 30. 11. 2026): do tohoto dne včetně má každý přihlášený
 * coworker bez placeného členství jediný den zdarma celkem. Platící člen má plná
 * pravidla. Přepsat jde env FREE_DAY_OPEN_UNTIL (YYYY-MM-DD, nebo "off").
 */
export const FREE_DAY_PROMO_UNTIL_DEFAULT = '2027-02-02';
/** Kolik dní zdarma má neplatící coworker za celé období zdarma. */
export const FREE_DAY_PROMO_DAYS = 1;

export type FreeVisitStatus = 'booked' | 'checked_in' | 'cancelled' | 'no_show';

/** Stavy, které čerpají limit i kapacitu. Zrušená rezervace nečerpá nic. */
export const COUNTED_STATUSES: FreeVisitStatus[] = ['booked', 'checked_in', 'no_show'];

export const STATUS_LABEL: Record<FreeVisitStatus, string> = {
  booked: 'Rezervováno',
  checked_in: 'Potvrzeno na recepci',
  cancelled: 'Zrušeno',
  no_show: 'Nedostavil se',
};

export type FreeDayReason =
  | 'invalid_date'
  | 'past'
  | 'too_far'
  | 'disabled'
  | 'not_logged_in'
  | 'not_member'
  | 'membership_ends'
  | 'same_day'
  | 'month_limit'
  | 'quarter_limit'
  | 'year_limit'
  | 'promo_used'
  | 'full';

export class FreeDayError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 409) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// ─── Kalendářní dny v Praze ──────────────────────────────────────────────────

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Kalendářní den v Praze pro daný okamžik, "YYYY-MM-DD". */
export function pragueDay(at: Date): string {
  // en-CA formátuje jako YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: FREE_DAY_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(at);
}

export function isValidDay(day: unknown): day is string {
  if (typeof day !== 'string') return false;
  const m = DAY_RE.exec(day);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.toISOString().slice(0, 10) === day;
}

/** "YYYY-MM-DD" → půlnoc UTC toho dne (tak se den ukládá do `visitDate`). */
export function dayToDate(day: string): Date {
  const m = DAY_RE.exec(day);
  if (!m) throw new Error(`Neplatné datum: ${day}`);
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
}

/** `visitDate` z DB → "YYYY-MM-DD". */
export function dateToDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = dayToDate(day);
  d.setUTCDate(d.getUTCDate() + n);
  return dateToDay(d);
}

export function periodOf(day: string): { year: number; month: number; quarter: number } {
  const d = dayToDate(day);
  const month = d.getUTCMonth() + 1;
  return { year: d.getUTCFullYear(), month, quarter: Math.floor((month - 1) / 3) + 1 };
}

const MONTHS_LOCATIVE = ['lednu', 'únoru', 'březnu', 'dubnu', 'květnu', 'červnu', 'červenci', 'srpnu', 'září', 'říjnu', 'listopadu', 'prosinci'];

/** "5. 1. 2027" */
export function formatDayCz(day: string): string {
  const { year, month } = periodOf(day);
  return `${+day.slice(8, 10)}. ${month}. ${year}`;
}

function nextQuarterStart(day: string): string {
  const { year, quarter } = periodOf(day);
  if (quarter === 4) return `${year + 1}-01-01`;
  return `${year}-${String(quarter * 3 + 1).padStart(2, '0')}-01`;
}

// ─── Nárok (členství) ────────────────────────────────────────────────────────

export interface EntitlementInput {
  /** Den návštěvy. */
  day: string;
  /** Přihlášený uživatel? */
  loggedIn: boolean;
  /** Výsledek `hasPaidAccess` (teď). */
  paidNow: boolean;
  /** Platí právě teď placený tier na profilu (ne jen role správce)? */
  tierActiveNow: boolean;
  /** Konec placeného členství z profilu, null = bez konce. */
  membershipEnd: Date | null;
  /**
   * Konec období zdarma (včetně). Do něj má neplatící přihlášený coworker
   * jediný den zdarma celkem. null = období zdarma neběží.
   */
  openUntil?: string | null;
}

export type Check =
  | { ok: true; kind?: 'paid' | 'promo'; promoUntil?: string }
  | { ok: false; reason: FreeDayReason; message: string };

export function checkEntitlement(i: EntitlementInput): Check {
  if (!i.loggedIn) return { ok: false, reason: 'not_logged_in', message: 'Pro rezervaci dne zdarma se přihlaste.' };

  let paidFail: Check | null = null;
  if (!i.paidNow) {
    paidFail = { ok: false, reason: 'not_member', message: 'Den zdarma je výhoda placeného členství COWORKINGS.cz.' };
  } else if (i.tierActiveNow && i.membershipEnd && pragueDay(i.membershipEnd) < i.day) {
    paidFail = {
      ok: false,
      reason: 'membership_ends',
      message: `Vaše členství končí ${formatDayCz(pragueDay(i.membershipEnd))}, v den návštěvy už nebude platit.`,
    };
  }
  // Placený přístup bez placeného tieru = super_admin nebo správce coworkingu
  // (hasPaidAccess). Ti nemají konec členství, platí i v den návštěvy.
  if (!paidFail) return { ok: true, kind: 'paid' };

  // Neplatící (nebo členství v den návštěvy neplatí): období zdarma, jeden den celkem.
  if (i.openUntil && isValidDay(i.openUntil) && i.day <= i.openUntil) {
    return { ok: true, kind: 'promo', promoUntil: i.openUntil };
  }
  return paidFail;
}

/** Kolik dnů zdarma z období zdarma už člen čerpá (čerpající rezervace na dny do konce období). */
export function promoUsed(mine: MyVisit[], promoUntil: string): number {
  return mine.filter((v) => (COUNTED_STATUSES as string[]).includes(v.status) && v.day <= promoUntil).length;
}

/** Pomocník pro routy: platí placený tier na profilu teď? (stejná logika jako membership.ts) */
const PAID_TIERS = new Set(['monthly', 'yearly', 'corporate', 'small', 'medium', 'large', 'trial_monthly', 'trial_yearly']);
export function tierActiveAt(tier: string | null | undefined, end: Date | null | undefined, at: Date): boolean {
  if (!tier || tier === 'free') return false;
  if (!PAID_TIERS.has(tier) && !tier.startsWith('trial')) return false;
  if (!end) return true;
  return new Date(end) > at;
}

// ─── Pravidla rezervace (čistá funkce) ───────────────────────────────────────

export interface MyVisit {
  coworkingSlug: string;
  day: string;
  status: string;
}

export interface BookingInput {
  day: string;
  today: string;
  coworkingSlug: string;
  setting: { enabled: boolean; dailyCapacity: number } | null;
  /** Kolik čerpajících rezervací už v coworku na ten den je. */
  takenThatDay: number;
  entitlement: Check;
  /** Rezervace člena (libovolné stavy, funkce si vyfiltruje čerpající). */
  mine: MyVisit[];
}

export function evaluateBooking(i: BookingInput): Check {
  if (!isValidDay(i.day)) return { ok: false, reason: 'invalid_date', message: 'Neplatné datum.' };
  if (i.day < i.today) return { ok: false, reason: 'past', message: 'Den zdarma jde zarezervovat jen na dnešek nebo dopředu.' };
  if (i.day > addDays(i.today, FREE_DAY_LIMITS.horizonDays)) {
    return { ok: false, reason: 'too_far', message: `Rezervovat jde nejvýš ${FREE_DAY_LIMITS.horizonDays} dní dopředu.` };
  }
  if (!i.setting || !i.setting.enabled) {
    return { ok: false, reason: 'disabled', message: 'Tento coworking teď den zdarma nenabízí.' };
  }
  if (!i.entitlement.ok) return i.entitlement;

  const p = periodOf(i.day);
  const counted = i.mine.filter((v) => (COUNTED_STATUSES as string[]).includes(v.status));

  if (counted.some((v) => v.day === i.day)) {
    return { ok: false, reason: 'same_day', message: 'Na tento den už den zdarma máte.' };
  }

  // Období zdarma pro neplatící: jediný den celkem, v kterémkoli coworku.
  if (i.entitlement.kind === 'promo' && i.entitlement.promoUntil) {
    if (promoUsed(i.mine, i.entitlement.promoUntil) >= FREE_DAY_PROMO_DAYS) {
      return {
        ok: false,
        reason: 'promo_used',
        message: `Do ${formatDayCz(i.entitlement.promoUntil)} máte bez placeného členství jeden den zdarma a ten už je využitý. Další dny zdarma jsou výhoda členství.`,
      };
    }
  }

  const inMonth = counted.filter((v) => {
    const q = periodOf(v.day);
    return q.year === p.year && q.month === p.month;
  }).length;
  if (inMonth >= FREE_DAY_LIMITS.perMonth) {
    return {
      ok: false,
      reason: 'month_limit',
      message: `V ${MONTHS_LOCATIVE[p.month - 1]} ${p.year} už máte všechny ${FREE_DAY_LIMITS.perMonth} dny zdarma.`,
    };
  }

  const here = counted.filter((v) => v.coworkingSlug === i.coworkingSlug);
  const hereQuarter = here.filter((v) => {
    const q = periodOf(v.day);
    return q.year === p.year && q.quarter === p.quarter;
  }).length;
  if (hereQuarter >= FREE_DAY_LIMITS.perCoworkingQuarter) {
    return {
      ok: false,
      reason: 'quarter_limit',
      message: `V tomto coworku už máte den zdarma v ${p.quarter}. čtvrtletí ${p.year}. Další jde nejdřív od ${formatDayCz(nextQuarterStart(i.day))}.`,
    };
  }
  const hereYear = here.filter((v) => periodOf(v.day).year === p.year).length;
  if (hereYear >= FREE_DAY_LIMITS.perCoworkingYear) {
    return {
      ok: false,
      reason: 'year_limit',
      message: `V tomto coworku jste v roce ${p.year} vyčerpali ${FREE_DAY_LIMITS.perCoworkingYear} dny zdarma.`,
    };
  }

  if (i.takenThatDay >= i.setting.dailyCapacity) {
    return { ok: false, reason: 'full', message: 'Na tento den už je v coworku plno.' };
  }
  return { ok: true };
}

/** Kolik dnů zdarma zbývá v měsíci daného dne. */
export function remainingInMonth(mine: MyVisit[], day: string): number {
  const p = periodOf(day);
  const used = mine.filter((v) => {
    if (!(COUNTED_STATUSES as string[]).includes(v.status)) return false;
    const q = periodOf(v.day);
    return q.year === p.year && q.month === p.month;
  }).length;
  return Math.max(0, FREE_DAY_LIMITS.perMonth - used);
}

// ─── Kód rezervace ───────────────────────────────────────────────────────────

// Bez snadno zaměnitelných znaků (0/O, 1/I/L).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateCode(len = 8): string {
  const bytes = new Uint8Array(len);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const c = raw.toUpperCase().replace(/[\s-]/g, '');
  return /^[A-Z0-9]{6,12}$/.test(c) ? c : null;
}

// ─── Transakce ───────────────────────────────────────────────────────────────

type Db = PrismaClient;
type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

/**
 * Transakční zámek. Drží se do konce transakce, funguje i přes PgBouncer
 * v transakčním režimu. Pořadí zamykání je vždy člen → coworking+den,
 * takže dva souběžné požadavky na sebe nemůžou čekat do kříže.
 */
async function lock(tx: Tx, key: string) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${key}))`;
}

export interface BookArgs {
  profileId: string;
  coworkingSlug: string;
  day: string;
  now: Date;
  entitlement: Check;
}

export interface BookedVisit {
  id: string;
  code: string;
  day: string;
  coworkingSlug: string;
}

/**
 * Založí rezervaci. Všechny limity se kontrolují uvnitř transakce pod zámky
 * člena a coworkingu+dne, takže dva kliky naráz ani souboj o poslední místo
 * nepropustí víc rezervací, než pravidla dovolí. Částečné unikátní indexy
 * v DB (jeden den na člena, jeden coworking za čtvrtletí) jsou druhá pojistka.
 */
export async function bookFreeDay(db: Db, a: BookArgs): Promise<BookedVisit> {
  if (!isValidDay(a.day)) throw new FreeDayError('invalid_date', 'Neplatné datum.', 400);
  const today = pragueDay(a.now);
  const { year, month, quarter } = periodOf(a.day);
  const visitDate = dayToDate(a.day);

  const run = () =>
    db.$transaction(
      async (tx) => {
        await lock(tx, `free-day:member:${a.profileId}`);
        await lock(tx, `free-day:cw:${a.coworkingSlug}:${a.day}`);

        const setting = await tx.freeDaySetting.findUnique({ where: { coworkingSlug: a.coworkingSlug } });
        const mineRows = await tx.freeVisit.findMany({
          where: {
            profileId: a.profileId,
            status: { in: COUNTED_STATUSES },
            // od začátku minulého roku: období zdarma běží přes přelom roku
            visitDate: { gte: dayToDate(`${year - 1}-01-01`), lt: dayToDate(`${year + 1}-01-01`) },
          },
          select: { coworkingSlug: true, visitDate: true, status: true },
        });
        const takenThatDay = await tx.freeVisit.count({
          where: { coworkingSlug: a.coworkingSlug, visitDate, status: { in: COUNTED_STATUSES } },
        });

        const check = evaluateBooking({
          day: a.day,
          today,
          coworkingSlug: a.coworkingSlug,
          setting,
          takenThatDay,
          entitlement: a.entitlement,
          mine: mineRows.map((r) => ({ coworkingSlug: r.coworkingSlug, day: dateToDay(r.visitDate), status: r.status })),
        });
        if (!check.ok) throw new FreeDayError(check.reason, check.message, 409);

        const created = await tx.freeVisit.create({
          data: {
            profileId: a.profileId,
            coworkingSlug: a.coworkingSlug,
            visitDate,
            year,
            month,
            quarter,
            status: 'booked',
            code: generateCode(),
          },
          select: { id: true, code: true, coworkingSlug: true, visitDate: true },
        });
        return { id: created.id, code: created.code, coworkingSlug: created.coworkingSlug, day: dateToDay(created.visitDate) };
      },
      { maxWait: 10_000, timeout: 15_000 }
    );

  try {
    return await run();
  } catch (e) {
    if (e instanceof FreeDayError) throw e;
    // Unikátní index: buď kolize kódu (zkusíme znovu), nebo pojistka limitů.
    if ((e as { code?: string })?.code === 'P2002') {
      const target = String((e as { meta?: { target?: unknown } }).meta?.target ?? '');
      if (target.includes('code')) return run();
      throw new FreeDayError('conflict', 'Rezervaci se nepodařilo založit, tento den nebo čtvrtletí už máte obsazené.', 409);
    }
    throw e;
  }
}

/** Zrušení členem: jen vlastní, jen ve stavu rezervováno, nejpozději v den návštěvy. */
export async function cancelFreeDay(
  db: Db,
  a: { visitId: string; profileId: string | null; actorId: string; isSuperAdmin: boolean; now: Date }
) {
  const visit = await db.freeVisit.findUnique({ where: { id: a.visitId } });
  if (!visit || (!a.isSuperAdmin && visit.profileId !== a.profileId)) {
    throw new FreeDayError('not_found', 'Rezervace nenalezena.', 404);
  }
  if (visit.status !== 'booked') throw new FreeDayError('bad_status', 'Zrušit jde jen rezervaci, která ještě neproběhla.', 409);
  if (dateToDay(visit.visitDate) < pragueDay(a.now)) {
    throw new FreeDayError('past', 'Den návštěvy už minul, rezervaci nejde zrušit.', 409);
  }
  // updateMany s podmínkou na stav = atomické proti souběžnému potvrzení na recepci
  const res = await db.freeVisit.updateMany({
    where: { id: visit.id, status: 'booked' },
    data: { status: 'cancelled', cancelledAt: a.now, cancelledById: a.actorId },
  });
  if (res.count !== 1) throw new FreeDayError('bad_status', 'Rezervace se mezitím změnila.', 409);
  return visit;
}

/** Potvrzení příchodu na recepci (kód rezervace). */
export async function checkInFreeDay(
  db: Db,
  a: { coworkingSlug: string; code: string; actorId: string; now: Date; memberEntitled: (visit: { profileId: string; day: string }) => Promise<Check> }
) {
  const visit = await db.freeVisit.findUnique({ where: { code: a.code } });
  if (!visit || visit.coworkingSlug !== a.coworkingSlug) {
    throw new FreeDayError('not_found', 'Rezervace s tímto kódem v tomto coworku neexistuje.', 404);
  }
  const day = dateToDay(visit.visitDate);
  const today = pragueDay(a.now);
  if (visit.status === 'checked_in') throw new FreeDayError('already', 'Příchod už byl potvrzený.', 409);
  if (visit.status !== 'booked') throw new FreeDayError('bad_status', `Rezervace je ve stavu „${STATUS_LABEL[visit.status as FreeVisitStatus] ?? visit.status}".`, 409);
  if (day > today) throw new FreeDayError('early', `Rezervace je až na ${formatDayCz(day)}.`, 409);
  if (day < addDays(today, -FREE_DAY_LIMITS.lateCheckInDays)) {
    throw new FreeDayError('late', 'Na potvrzení příchodu je už pozdě.', 409);
  }
  const ent = await a.memberEntitled({ profileId: visit.profileId, day });
  if (!ent.ok) throw new FreeDayError('not_member', 'Členství tohoto člena v den návštěvy neplatí, den zdarma mu nepatří.', 409);

  const res = await db.freeVisit.updateMany({
    where: { id: visit.id, status: 'booked' },
    data: { status: 'checked_in', checkedInAt: a.now, checkedInById: a.actorId },
  });
  if (res.count !== 1) throw new FreeDayError('bad_status', 'Rezervace se mezitím změnila.', 409);
  return visit;
}

/** Označení „nedostavil se": až po dni návštěvy. Den zdarma se tím čerpá. */
export async function markNoShow(db: Db, a: { coworkingSlug: string; visitId: string; actorId: string; now: Date }) {
  const visit = await db.freeVisit.findUnique({ where: { id: a.visitId } });
  if (!visit || visit.coworkingSlug !== a.coworkingSlug) throw new FreeDayError('not_found', 'Rezervace nenalezena.', 404);
  if (visit.status !== 'booked') throw new FreeDayError('bad_status', 'Jako nedostavil se jde označit jen rezervace, která neproběhla.', 409);
  if (dateToDay(visit.visitDate) >= pragueDay(a.now)) {
    throw new FreeDayError('early', 'Nedostavil se jde označit až den po návštěvě.', 409);
  }
  const res = await db.freeVisit.updateMany({
    where: { id: visit.id, status: 'booked' },
    data: { status: 'no_show', noShowAt: a.now },
  });
  if (res.count !== 1) throw new FreeDayError('bad_status', 'Rezervace se mezitím změnila.', 409);
  return visit;
}
