import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { safeUrl } from '@/lib/safe-url';
import { hasPaidAccess } from '@/lib/membership';
import { validateEventImageUrl } from '@/lib/validation';

// Fieldy pro veřejný výpis. Chybí description a imageUrl - obrázek se ukládá
// jako base64 data URL (až 1,4 MB na event), takže patří jen na detail, ne do
// seznamu, kde ho karty ani nezobrazují.
const PUBLIC_LIST_SELECT = {
  id: true,
  coworkingSlug: true,
  title: true,
  eventType: true,
  startDate: true,
  endDate: true,
  isAllDay: true,
  isFree: true,
  price: true,
  maxAttendees: true,
  location: true,
  externalUrl: true,
} as const;

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
// Strop na číslo stránky, aby ?page=99999999999 neposlalo do Prismy skip mimo
// rozsah Int a nespadlo to na 500.
const MAX_PAGE = 10_000;

/** parseInt s pojistkou: nečíselný nebo nekladný vstup spadne na fallback. */
function positiveInt(raw: string | null, fallback: number, max: number): number {
  const n = parseInt(raw ?? '', 10);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(max, n);
}

// Hranici dne počítáme v Europe/Prague, ne v časové zóně serveru (Vercel běží
// v UTC). Jinak by akce začínající mezi půlnocí a druhou hodinou českého času
// zmizely z výpisu o hodinu až dvě dřív, než doopravdy proběhnou.
const PRAGUE_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Prague',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hour12: false,
});

/** Posun pražského času proti UTC v daném okamžiku (+1 h, v létě +2 h). */
function pragueOffsetMs(instant: Date): number {
  const p: Record<string, string> = {};
  for (const part of PRAGUE_FORMAT.formatToParts(instant)) {
    if (part.type !== 'literal') p[part.type] = part.value;
  }
  const asUtc = Date.UTC(
    Number(p.year), Number(p.month) - 1, Number(p.day),
    // Některé verze ICU vrací o půlnoci hodinu 24.
    Number(p.hour) % 24, Number(p.minute), Number(p.second)
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Skutečný okamžik, kdy v Praze začal dnešek. */
function pragueDayStart(now: Date = new Date()): Date {
  const offset = pragueOffsetMs(now);
  // Posun na pražský čas, ořez na půlnoc a zpátky na skutečný okamžik.
  const pragueNow = new Date(now.getTime() + offset);
  const midnightAsUtc = Date.UTC(
    pragueNow.getUTCFullYear(), pragueNow.getUTCMonth(), pragueNow.getUTCDate()
  );
  const firstGuess = new Date(midnightAsUtc - offset);
  // O víkendu přechodu na letní čas se posun o půlnoci liší od posunu teď.
  const midnightOffset = pragueOffsetMs(firstGuess);
  return midnightOffset === offset ? firstGuess : new Date(midnightAsUtc - midnightOffset);
}

// ---------------------------------------------------------------------------
// GET - public events (paginated) OR ?mine=true for current user's events
// ---------------------------------------------------------------------------

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mine        = searchParams.get('mine') === 'true';
  const page        = positiveInt(searchParams.get('page'), 1, MAX_PAGE);
  const limit       = positiveInt(searchParams.get('limit'), DEFAULT_LIMIT, MAX_LIMIT);
  const offset      = (page - 1) * limit;
  const cwSlug      = searchParams.get('coworking') ?? null;
  // Nadcházející akce jsou výchozí chování, ?upcoming=true si je vyžádá
  // výslovně, ?past=true vrátí archiv proběhlých. Když přijde obojí, vyhrává
  // upcoming.
  const wantsUpcoming = searchParams.get('upcoming') === 'true';
  const past          = !wantsUpcoming && searchParams.get('past') === 'true';

  if (mine) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Nepřihlášen' }, { status: 401 });
    }
    const events = await prisma.event.findMany({
      where: { userId: session.user.id },
      orderBy: { startDate: 'desc' },
      take: 100,
    });
    return NextResponse.json({ events });
  }

  // Public: paginated, optionally filtered.
  // Výchozí výpis = jen nadcházející akce od nejbližší. Hranice je začátek
  // pražského dne, aby akce, která už dnes začala, z výpisu nevypadla.
  const dayStart = pragueDayStart();

  const where: Record<string, unknown> = {};
  if (cwSlug) where.coworkingSlug = cwSlug;
  where.startDate = past ? { lt: dayStart } : { gte: dayStart };

  const [events, total] = await Promise.all([
    prisma.event.findMany({
      where,
      select: PUBLIC_LIST_SELECT,
      orderBy: { startDate: past ? 'desc' : 'asc' },
      take: limit,
      skip: offset,
    }),
    prisma.event.count({ where }),
  ]);

  return NextResponse.json(
    { events, total, page, limit, pages: Math.ceil(total / limit) },
    { headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=120' } }
  );
}

// ---------------------------------------------------------------------------
// POST - create new event
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Pro přidání eventu se musíte přihlásit.' }, { status: 401 });
  }

  const userId = session.user.id;
  const role: string = (session.user as Record<string, unknown>).role as string ?? 'coworker';

  const paid = await hasPaidAccess(userId, role);
  if (!paid) {
    return NextResponse.json(
      { error: 'Přidávání eventů je dostupné pouze platícím členům.', code: 'PAID_ONLY' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const {
      title, description, eventType,
      startDate, endDate, isAllDay,
      maxAttendees, price, isFree,
      externalUrl, imageUrl, location,
      coworkingSlug,
    } = body;

    if (!title?.trim()) return NextResponse.json({ error: 'Název eventu je povinný.' }, { status: 400 });
    if (!startDate)      return NextResponse.json({ error: 'Datum začátku je povinné.' }, { status: 400 });
    if (!coworkingSlug?.trim()) return NextResponse.json({ error: 'Vyberte coworking.' }, { status: 400 });

    // Obrázek: buď odkaz, nebo nahraný soubor jako data URL. Schéma i délku
    // hlídá sdílený helper, stejně jako v PATCH /api/events/[id].
    const image = validateEventImageUrl(imageUrl);
    if (!image.ok) {
      return NextResponse.json({ error: image.error }, { status: image.status });
    }

    const event = await prisma.event.create({
      data: {
        userId,
        coworkingSlug,
        title: title.trim(),
        description: description?.trim() ?? null,
        eventType: eventType ?? 'other',
        startDate: new Date(startDate),
        endDate: endDate ? new Date(endDate) : null,
        isAllDay: isAllDay ?? false,
        maxAttendees: maxAttendees ? parseInt(maxAttendees) : null,
        price: !isFree && price ? parseFloat(price) : null,
        isFree: isFree ?? true,
        location: location?.trim() ?? null,
        // Odkaz na akci se na /udalosti vykresluje do href, takže jen http(s).
        externalUrl: safeUrl(externalUrl),
        imageUrl: image.value,
      },
    });

    return NextResponse.json({ success: true, id: event.id });
  } catch (err) {
    console.error('Event create error:', err);
    return NextResponse.json({ error: 'Chyba při ukládání eventu.' }, { status: 500 });
  }
}
