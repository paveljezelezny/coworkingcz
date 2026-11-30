// Jedno místo pravdy pro SEO: kanonická adresa webu, jméno a stav spuštění.
// Edge-safe (bere ho i middleware přes invite.ts), takže sem nepatří nic z Node.

/** Kanonický původ webu bez lomítka na konci. Vždy www varianta. */
export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.coworkings.cz').replace(/\/+$/, '');

export const SITE_NAME = 'COWORKINGS.cz';

/**
 * Datum poslední změny statických dat katalogu (src/lib/data/coworkings.ts).
 * Při úpravě dat ho posuň ručně. Jde do sitemapy jako lastmod a na stránky
 * měst jako "stav k". Nikdy sem nedávej new Date(): datum, které se mění při
 * každém buildu, vyhledávače přestanou brát vážně a čtenáři lže.
 */
export const CATALOG_UPDATED = '2026-11-30';

/**
 * Je web veřejně otevřený? Totéž co vypnutá pozvánková brána.
 * Dokud je brána zapnutá, sitemap nabízí jen stránky, které brána pouští,
 * a robots.txt nic dalšího neslibuje. V den otevření (DISABLE_INVITE_GATE=true
 * a nové nasazení) se obojí přepne samo, žádný noindex se ručně neodstraňuje.
 */
export function isPublicLaunch(): boolean {
  return process.env.DISABLE_INVITE_GATE === 'true';
}

/** Náhled pro sdílení (app/opengraph-image.tsx). Stránka s vlastním openGraph
 *  ho musí uvést sama, protože objekt openGraph se z layoutu nedědí po polích. */
export const OG_IMAGE = { url: '/opengraph-image', width: 1200, height: 630, alt: `${SITE_NAME} - katalog coworkingů v České republice` };

/**
 * Dlouhé pomlčky na krátké. Pravidlo projektu: v textech webu jen "-".
 * Statická data jsou čistá, ale přepisy z DB píšou provozovatelé sami.
 */
export function noLongDash<T>(value: T): T {
  if (typeof value === 'string') return value.replace(/[\u2014\u2013]/g, '-') as unknown as T;
  if (Array.isArray(value)) return value.map((v) => noLongDash(v)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = noLongDash(v);
    return out as T;
  }
  return value;
}

/** Motto webu. Rozhodnutí vlastníka z 30. 11. 2026: žádné "největší portál",
 *  dokud to neumíme doložit. Jedno místo, ať se texty nerozejdou. */
export const SITE_TAGLINE = 'Pracujeme na největším coworkingovém portálu.';

/** Poslední den, kdy je členství coworkera zdarma (rozhodnutí z 30. 11. 2026). */
export const FREE_MEMBERSHIP_UNTIL = '2027-02-02';

/**
 * Věta o tom, že se coworkeři a freelanceři mohou přidat zdarma. Váže se na
 * datum, aby po 2. 2. 2027 nelhala: registrace účtu zůstává zdarma, profil
 * v adresáři je pak součást placeného členství.
 */
export function joinFreeNote(now: Date = new Date()): string {
  const today = now.toISOString().slice(0, 10);
  return today <= FREE_MEMBERSHIP_UNTIL
    ? `Coworkeři a freelanceři se mohou přidat zdarma. Do ${formatDateCs(FREE_MEMBERSHIP_UNTIL)} je zdarma i členství s profilem v adresáři.`
    : 'Coworkeři a freelanceři se mohou zdarma registrovat. Profil v adresáři je součástí členství.';
}

/** Absolutní adresa z cesty. */
export function absoluteUrl(path: string): string {
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

/** "2026-11-03" -> "3. 11. 2026" */
export function formatDateCs(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d}. ${m}. ${y}`;
}

/** JSON-LD do <script>. "<" se escapuje, texty jdou i z DB. */
export function jsonLdHtml(data: unknown): { __html: string } {
  return { __html: JSON.stringify(data).replace(/</g, '\\u003c') };
}

/**
 * Metadata běžné veřejné stránky: titulek, popis, kanonická adresa a Open Graph
 * se stejnými hodnotami. Bez vlastního openGraph stránka dědí ten z root
 * layoutu, takže by se při sdílení tvářila jako homepage (og:url i og:title).
 */
export function pageMeta({ title, description, path }: { title: string; description: string; path: string }) {
  return {
    title: `${title} | ${SITE_NAME}`,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website' as const,
      locale: 'cs_CZ',
      siteName: SITE_NAME,
      url: path,
      title,
      description,
      images: [OG_IMAGE],
    },
  };
}
