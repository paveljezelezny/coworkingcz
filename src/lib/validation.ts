/**
 * Sdílená validace vstupů od uživatelů.
 *
 * Obrázek u eventu se ukládá buď jako odkaz, nebo jako base64 data URL přímo
 * do DB. Kontrolovat ho proto musí každá cesta, která ho zapisuje: POST
 * /api/events i PATCH /api/events/[id] (tudy jde editace eventu v profilu).
 */

// Strop na délku imageUrl. Formulář pouští soubory do 1 MB a base64 je o
// třetinu větší, 1,5 MB je tedy rezerva. Delší data URL nafoukne DB.
export const MAX_IMAGE_URL_LEN = 1_500_000;

// Odkaz pouštíme jen s http/https schématem (javascript:, vbscript: a spol. ne).
const IMAGE_LINK_RE = /^https?:\/\//i;

// Do data URL pouštíme jen rastrové formáty. SVG umí nést skript a obrázek se
// vykresluje přímo z uložené hodnoty, takže do allowlistu nepatří.
const IMAGE_DATA_RE = /^data:image\/(png|jpeg|jpg|webp|gif|avif)[;,]/i;

export type ImageUrlCheck =
  | { ok: true; value: string | null }
  | { ok: false; error: string; status: number };

/**
 * Ověří a normalizuje imageUrl z těla požadavku.
 *
 * Prázdná hodnota, null i cokoli jiného než řetězec znamená "bez obrázku"
 * (u PATCH tedy smazání). Vrácenou hodnotu `value` zapisuj do DB, nikdy ne
 * původní vstup.
 */
export function validateEventImageUrl(raw: unknown): ImageUrlCheck {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return { ok: true, value: null };

  if (!IMAGE_LINK_RE.test(value) && !IMAGE_DATA_RE.test(value)) {
    return {
      ok: false,
      status: 400,
      error: 'Obrázek musí být odkaz (http/https) nebo nahraný soubor (JPG, PNG, WebP, GIF, AVIF).',
    };
  }

  if (value.length > MAX_IMAGE_URL_LEN) {
    return {
      ok: false,
      status: 413,
      error: 'Obrázek je moc velký. Nahrajte soubor do 1 MB, nebo vložte odkaz na obrázek.',
    };
  }

  return { ok: true, value };
}

// ─── Inzeráty na marketplace ─────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Je hodnota řetězec do dané délky? Prázdné a nevyplněné projde. */
function strOk(v: unknown, max: number): boolean {
  if (v === undefined || v === null || v === '') return true;
  return typeof v === 'string' && v.length <= max;
}

/**
 * Typy a délky polí inzerátu pro POST i PATCH. Vrací českou chybu, nebo null.
 * Bez toho šlo do DB (a pak do veřejného výpisu) uložit cokoli libovolné
 * délky a kontaktní "e-mail", který e-mailem není.
 */
export function validateListingInput(body: Record<string, unknown>): string | null {
  if (!strOk(body.title, 150)) return 'Nadpis může mít nejvýš 150 znaků.';
  if (!strOk(body.description, 5000)) return 'Popis může mít nejvýš 5000 znaků.';
  if (!strOk(body.category, 50)) return 'Neplatná kategorie.';
  if (!strOk(body.priceType, 30)) return 'Neplatný typ ceny.';
  if (!strOk(body.location, 150)) return 'Lokalita může mít nejvýš 150 znaků.';
  if (!strOk(body.contactPhone, 30)) return 'Telefon může mít nejvýš 30 znaků.';
  if (!strOk(body.contactEmail, 254)) return 'Neplatný kontaktní e-mail.';
  if (typeof body.contactEmail === 'string' && body.contactEmail.trim() && !EMAIL_RE.test(body.contactEmail.trim())) {
    return 'Neplatný kontaktní e-mail.';
  }
  for (const key of ['workType', 'experienceLevel', 'availableFrom', 'condition'] as const) {
    if (!strOk(body[key], 60)) return 'Neplatná hodnota pole.';
  }
  if (!strOk(body.externalUrl, 500)) return 'Odkaz může mít nejvýš 500 znaků.';
  if (typeof body.tags === 'string' && body.tags.length > 500) return 'Štítků je moc.';
  if (Array.isArray(body.tags)) {
    if (body.tags.length > 20) return 'Štítků může být nejvýš 20.';
    if (body.tags.some((t) => typeof t !== 'string' || t.length > 40)) return 'Neplatný štítek.';
  }
  return null;
}

// ─── Úpravy coworkingu od správce ────────────────────────────────────────────

const EDIT_STRING_LIMITS: Record<string, number> = {
  name: 150, shortDescription: 400, description: 10000,
  phone: 40, email: 254, website: 300,
  address: 200, city: 80, zipCode: 12,
  youtubeUrl: 300, matterportUrl: 300,
};
const PHOTO_URL_RE = /^(https?:\/\/|\/|data:image\/(png|jpeg|jpg|webp|gif|avif)[;,])/i;
const MAX_EDIT_JSON_LEN = 4_000_000;

/**
 * Kontrola těla PUT /api/coworkings/[slug]/edit. Pole se ukládají do JSONu
 * v CoworkingEdit a veřejný katalog je čte bez dalších kontrol, takže jedno
 * `photos: [null]` nebo `name: {}` shodilo /coworkingy všem návštěvníkům.
 */
export function validateCoworkingEdit(data: Record<string, unknown>): string | null {
  for (const [key, max] of Object.entries(EDIT_STRING_LIMITS)) {
    const v = data[key];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'string') return `Pole ${key} musí být text.`;
    if (v.length > max) return `Pole ${key} je moc dlouhé (max ${max} znaků).`;
  }
  if ('name' in data && (typeof data.name !== 'string' || !data.name.trim())) return 'Název nesmí být prázdný.';
  if ('city' in data && (typeof data.city !== 'string' || !data.city.trim())) return 'Město nesmí být prázdné.';

  for (const key of ['capacity', 'areaM2'] as const) {
    const v = data[key];
    if (v === undefined || v === null || v === '') continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1_000_000) return `Pole ${key} musí být číslo.`;
  }
  for (const key of ['amenities', 'venueTypes'] as const) {
    const v = data[key];
    if (v === undefined) continue;
    if (!Array.isArray(v) || v.length > 100 || v.some((x) => typeof x !== 'string' || x.length > 60)) {
      return `Pole ${key} musí být seznam textů.`;
    }
  }
  if (data.hasEventSpace !== undefined && typeof data.hasEventSpace !== 'boolean') return 'Neplatná hodnota hasEventSpace.';

  if (data.photos !== undefined) {
    const photos = data.photos;
    if (!Array.isArray(photos) || photos.length > 6) return 'Fotek může být nejvýš 6.';
    for (const p of photos) {
      if (!p || typeof p !== 'object' || Array.isArray(p)) return 'Neplatná fotka.';
      const { url, caption } = p as { url?: unknown; caption?: unknown };
      if (typeof url !== 'string' || !PHOTO_URL_RE.test(url.trim())) return 'Fotka musí být odkaz (http/https) nebo nahraný obrázek.';
      if (url.length > MAX_IMAGE_URL_LEN) return 'Fotka je moc velká.';
      if (caption !== undefined && caption !== null && (typeof caption !== 'string' || caption.length > 200)) return 'Popisek fotky je moc dlouhý.';
    }
  }
  if (data.rooms !== undefined && (!Array.isArray(data.rooms) || data.rooms.length > 50 || data.rooms.some((r) => !r || typeof r !== 'object'))) {
    return 'Neplatný seznam místností.';
  }
  for (const key of ['openingHours', 'prices', 'specialDeal'] as const) {
    const v = data[key];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'object' || Array.isArray(v)) return `Pole ${key} má neplatný tvar.`;
  }
  if (JSON.stringify(data).length > MAX_EDIT_JSON_LEN) return 'Ukládaná data jsou moc velká.';
  return null;
}
