// Provozovatel platformy COWORKINGS.cz - jedno místo pravdy.
//
// Údaje odpovídají zápisu v obchodním rejstříku (ARES, ověřeno 3. 11. 2026).
// Používá se na /podminky, /soukromi, /cookies a v patičce. Kdyby se firma
// někdy změnila, mění se tady, ne na pěti místech zvlášť - přesně tahle
// roztroušenost je důvod, proč na dokladu COW.OS pořád svítí jiná společnost.

export const OPERATOR = {
  name: 'Pracovna, s.r.o.',
  ico: '02093839',
  dic: 'CZ02093839',
  street: 'Vlkova 628/36',
  city: 'Žižkov, 130 00 Praha 3',
  /** 1. pád, pro samostatné uvedení. */
  court: 'Městský soud v Praze',
  /** 7. pád, do vazby „zapsaná v obchodním rejstříku vedeném ...". */
  courtBy: 'Městským soudem v Praze',
  /** Spisová značka. */
  fileRef: 'oddíl C, vložka 215495',
  email: 'info@coworkings.cz',
  /** Plátce DPH. Ceny placených služeb se proto uvádějí včetně daně. */
  vatPayer: true,
} as const;

/** Plná identifikace do právních textů, včetně zápisu v rejstříku. */
export const OPERATOR_LEGAL =
  `${OPERATOR.name}, IČO ${OPERATOR.ico}, DIČ ${OPERATOR.dic}, ` +
  `se sídlem ${OPERATOR.street}, ${OPERATOR.city}, zapsaná v obchodním ` +
  `rejstříku vedeném ${OPERATOR.courtBy}, ${OPERATOR.fileRef}`;

/**
 * Coworkingy, které provozuje sám provozovatel platformy.
 *
 * Katalog inzeruje i jeho vlastní prostory, a to má návštěvník vědět, aniž by
 * si musel spojovat adresu v patičce s adresou v záznamu.
 *
 * Jsou to interní slugy ze src/lib/data/coworkings.ts, ne veřejné customSlugy
 * a hlavně ne id: prvním argumentem createCoworking() je id (cw_pracovna_...),
 * kdežto slug se odvozuje z názvu. Podle id by se tohle nikdy netrefilo.
 *
 * Pozor: "Pracovna R51" v Českých Budějovicích sem NEPATŘÍ. Je to jiný podnik
 * se shodným jménem (riegrova51.cz), potvrdil vlastník 3. 11. 2026. Nepřidávat
 * ji sem jen proto, že se jmenuje stejně.
 */
export const OPERATOR_OWNED_SLUGS: readonly string[] = [
  'pracovna-vlkova-36',
  'pracovna-zlatnicka-12',
];

/** Sazba DPH, kterou provozovatel uplatňuje na placené služby platformy. */
export const VAT_RATE = 0.21;

/** Procento do textů, ať se nikde nepíše natvrdo jiné číslo než VAT_RATE. */
export const VAT_RATE_PCT = Math.round(VAT_RATE * 100);

/**
 * Z ceny bez DPH udělá cenu s DPH, zaokrouhlenou na celé koruny.
 * Ceník uvádí ceny bez DPH (rozhodnutí vlastníka 3. 11. 2026), ale spotřebitel
 * musí vidět i konečnou částku, takže se vedle ní dopočítává tahle.
 */
export function withVat(netPrice: number): number {
  return Math.round(netPrice * (1 + VAT_RATE));
}

/** Věta o DPH. Drží se u příznaku, ať se nerozejde s realitou. */
export const OPERATOR_VAT_NOTE = OPERATOR.vatPayer
  ? `Provozovatel platformy je plátcem DPH. Ceny placených služeb platformy jsou ` +
    `uvedené bez DPH, k ceně se připočítává DPH v zákonné sazbě (${VAT_RATE_PCT} %).`
  : 'Provozovatel platformy není plátcem DPH.';

/** Krátká varianta do patičky a drobného textu. */
export const OPERATOR_SHORT = `${OPERATOR.name}, IČO ${OPERATOR.ico}`;
