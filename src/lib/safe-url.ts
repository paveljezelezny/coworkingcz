/**
 * Jediná validace odkazů zadaných uživatelem.
 *
 * Používá se tam, kde se zadaná adresa vykresluje rovnou do href: odkazy
 * v profilu coworkera (/coworkeri) a odkaz na akci (/udalosti). Projde jen
 * http(s).
 * Zápis bez schématu doplníme na https://, všechno ostatní (javascript:, data:
 * a podobné) zahodíme. Používá se na vstupu (PUT /api/profile) i na výstupu
 * (GET /api/coworkers), kde je to obrana do hloubky pro záznamy uložené dřív.
 *
 * Vrací normalizovanou adresu oříznutou na 500 znaků, nebo null.
 */
export function safeUrl(raw: unknown): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString().slice(0, 500);
  } catch {
    return null;
  }
}
