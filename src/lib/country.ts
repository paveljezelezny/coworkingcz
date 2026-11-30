// Země a měna coworkingu.
//
// Katalog je český, ale od 30. 11. 2026 obsahuje i slovenské prostory a ty mají
// ceny v eurech. K ceně, která patří coworkingu, se proto nikde nesmí natvrdo
// psát "Kč": měna se bere odsud. Modul je čistý (bez serverových importů), aby
// ho mohly použít i klientské komponenty.

export type Country = 'CZ' | 'SK';
export type Currency = 'CZK' | 'EUR';

export const COUNTRIES: Country[] = ['CZ', 'SK'];

export const COUNTRY_LABEL: Record<Country, string> = { CZ: 'Česko', SK: 'Slovensko' };

/** "v Česku", "na Slovensku" - pro věty typu "coworkingy na Slovensku". */
export const COUNTRY_LOCATIVE: Record<Country, string> = { CZ: 'v Česku', SK: 'na Slovensku' };

/** Země záznamu. Chybějící pole znamená Česko (všechny starší záznamy). */
export function countryOf(cw: { country?: string | null }): Country {
  return cw.country === 'SK' ? 'SK' : 'CZ';
}

export function currencyOf(country: Country): Currency {
  return country === 'SK' ? 'EUR' : 'CZK';
}

export function currencySymbol(currency: Currency): string {
  return currency === 'EUR' ? '€' : 'Kč';
}

/** "1 250 Kč", "15 €", "12,50 €". Pevná mezera, ať se cena nezalomí. */
export function formatPrice(n: number, currency: Currency = 'CZK'): string {
  const num = new Intl.NumberFormat('cs-CZ', {
    minimumFractionDigits: 0,
    maximumFractionDigits: currency === 'EUR' ? 2 : 0,
  })
    .format(n)
    .replace(/\s/g, ' ');
  return `${num} ${currencySymbol(currency)}`;
}

/** Měna sady záznamů: eura jen když jsou všechny slovenské, jinak koruny. */
export function currencyOfAll(list: Array<{ country?: string | null }>): Currency {
  return list.length > 0 && list.every((c) => countryOf(c) === 'SK') ? 'EUR' : 'CZK';
}
