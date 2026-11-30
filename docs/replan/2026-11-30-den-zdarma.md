# Den zdarma pro členy (2026-11-30)

Platící člen (coworker) si na detailu coworkingu zarezervuje den zdarma, coworking ho zapíná ve správě, recepce potvrzuje příchod kódem. Pravidla zadal Pavel 30. 11. 2026.

## Úprava po rozhodnutí Pavla (30. 11. 2026 večer)

Pavel: „1) ano, den zdarma jde využít do 2.2. pouze jednou, jeden v jednom coworku, pro platící platí pravidla jak jsou. 2) jde rezervovat max 14 dnů dopředu, ano kdo nepřijde, propadne. 3) týmové členství ... spíše jsem pro stáhnutí."

- **Období zdarma:** do 2. 2. 2027 včetně (pražský čas, podle data návštěvy) má každý přihlášený coworker bez placeného členství **jediný den zdarma celkem**, v kterémkoli zapojeném coworku. Platí výchozí hodnota v kódu (`FREE_DAY_PROMO_UNTIL_DEFAULT` v `core.ts`), ve Vercelu nic nastavovat není potřeba. `FREE_DAY_OPEN_UNTIL=YYYY-MM-DD` datum posune, `FREE_DAY_OPEN_UNTIL=off` období vypne. Platící člen má dál plná pravidla. Člen, kterému placené členství skončí před dnem návštěvy, spadne v období zdarma do režimu jednoho dne. Po 2. 2. 2027 neplatící nárok nemá.
- Hlídá se na serveru pod zámkem člena (stejný jako u ostatních limitů), test: 4 rezervace naráz do 4 coworků, projde 1. Zrušená rezervace nárok vrací, nedostavil se ho čerpá. Hláška: „Do 2. 2. 2027 máte bez placeného členství jeden den zdarma a ten už je využitý."
- **Rezervace nejvýš 14 dní dopředu** (bylo 30).
- **Týmové členství staženo:** karta týmového plánu z `/ceniky` pryč, `teamYearlyPrice` a `teamMaxMembers` z `src/lib/types.ts` pryč. Zbytek ceníku beze změny. (Popisek tieru `team` v `/profil` zůstal, nic neslibuje.)

## Pravidla a kde se hlídají

Všechno je v `src/lib/free-day/core.ts` (`FREE_DAY_LIMITS`, `evaluateBooking`, `checkEntitlement`), server je jediný, kdo rozhoduje. UI pravidla jen zobrazuje.

| Pravidlo | Kde |
|---|---|
| Nárok jen s placeným členstvím (`hasPaidAccess`), platným i v den návštěvy | `checkEntitlement`, data z `memberContext` v `src/lib/free-day/server.ts` |
| Coworking musí mít den zdarma zapnutý, denní kapacita 1-50 | tabulka `FreeDaySetting`, CHECK v DB |
| Člen nejvýš 3 dny za kalendářní měsíc napříč coworky | `evaluateBooking` |
| V jednom coworku 1x za čtvrtletí a 3x za rok | `evaluateBooking` + částečný unikátní index `FreeVisit_active_quarter_key` |
| Jeden den zdarma na člena a den | `evaluateBooking` + index `FreeVisit_active_day_key` |
| Měsíc, čtvrtletí, rok podle data návštěvy v Europe/Prague | datum návštěvy je kalendářní den v Praze, „dnes" přes `pragueDay()` |

Souběh: rezervace běží v transakci se dvěma transakčními zámky (`pg_advisory_xact_lock`), nejdřív člen, pak coworking+den. Dva kliky naráz, souboj o poslední místo i souběžné rezervace jednoho člena do různých coworků se tak seřadí za sebe a limity se počítají až pod zámkem. Zámky fungují i přes PgBouncer v transakčním režimu. Částečné unikátní indexy jsou druhá pojistka přímo v DB.

Stavy rezervace: `booked` (rezervováno), `checked_in` (potvrzeno na recepci), `cancelled` (zrušeno), `no_show` (nedostavil se). Limit a kapacitu čerpají všechny kromě zrušené.

## Rozhodnutí, která udělal Claude a čekají na Pavla

1. **Jak dlouho dopředu:** dnes až dnes + 14 dní (rozhodl Pavel). Rezervace na dnešek jde. (`FREE_DAY_LIMITS.horizonDays`)
2. **Do kdy zrušit:** člen může zrušit, dokud je rezervace ve stavu rezervováno a den návštěvy nevypršel (i v den návštěvy). Po potvrzení na recepci ani po dni návštěvy zrušit nejde.
3. **Čerpá zrušená nebo nevyužitá rezervace limit?** Zrušená ne (uvolní místo i nárok). Nevyužitá ano: správce ji den po návštěvě označí „nedostavil se" a ta se počítá jako vybraný den. Neoznačená rezervace z minulosti se počítá taky (stav zůstane rezervováno). Kdo nepřijde a nezruší, o den přijde.
4. **Co když propadne členství:** při rezervaci se kontroluje, že členství platí ještě v den návštěvy (konec členství připadá na ten den nebo později). Když členství propadne až po rezervaci, rezervace zůstane, ale recepce ji nepotvrdí: potvrzení příchodu ověřuje členství znovu a odmítne s hláškou. Žádný noční úklid.
5. **[ROZHODNUTO, viz úprava výše] Období zdarma do 2. 2. 2027:** podle pravidla z 30. 11. má nárok jen placené členství, takže **výchozí stav je: jen placení členové**. Protože platit ale půjde až od 3. 2. 2027, do té doby by den zdarma reálně využili jen správci coworkingů (ti mají placený přístup automaticky). Je připravený přepínač: proměnná `FREE_DAY_OPEN_UNTIL=2027-02-02` ve Vercelu otevře den zdarma každému přihlášenému coworkerovi pro návštěvy do toho data. **Doporučení: zapnout**, sedí to s rozhodnutím „coworkeři mají členství zdarma do 2. 2. 2027".
6. **Další drobnosti:**
   - Správce může potvrdit příchod v den návštěvy a ještě 3 dny po něm (zapomenutá recepce). „Nedostavil se" jde označit až den po návštěvě.
   - Když coworking den zdarma vypne nebo sníží kapacitu, už založené rezervace platí dál. Rušit cizí rezervace správce neumí.
   - Správce v seznamu vidí jen jméno člena a kód, ne e-mail ani telefon.
   - Kdo si rezervuje den zdarma a nemá ještě profil coworkera, dostane ho založený jako **neveřejný**, aby se jen rezervací nedostal do adresáře.
   - Oznámení coworkingu chodí na e-maily uživatelů se schváleným claimem, ne na veřejný e-mail z profilu prostoru.
   - Týmové členství Pavel stáhl, z ceníku je pryč.

## Změny

Nové soubory:

- `src/lib/free-day/core.ts` - pravidla, kalendář v Praze, transakce (rezervace, zrušení, recepce, nedostavil se). Bez runtime importů, testuje se přímo přes `node --test`.
- `src/lib/free-day/server.ts` - session, převod slugu, nárok přes `hasPaidAccess`, oprávnění správce (schválený claim nebo super_admin), e-maily.
- `src/app/api/free-days/availability/route.ts` - GET volné dny coworkingu + u přihlášeného důvod u každého dne.
- `src/app/api/free-days/route.ts` - GET moje rezervace a zbývající nárok, POST rezervace.
- `src/app/api/free-days/[id]/cancel/route.ts` - POST zrušení (člen jen svou, super_admin kteroukoli).
- `src/app/api/free-days/manage/route.ts` - GET/PUT nastavení a rezervace pro správce, POST potvrzení příchodu kódem a „nedostavil se".
- `src/components/free-day/FreeDayBooking.tsx` - blok „Den zdarma pro členy" na detailu (klientský, detail zůstává ISR, bez zapnutého dne zdarma se nevykreslí nic).
- `src/components/free-day/MyFreeDays.tsx` - karta „Dny zdarma" v `/profil`.
- `src/components/free-day/FreeDayManager.tsx` - záložka „Den zdarma" v `/spravce/[slug]`.
- `prisma/sql/2026-11-30-free-day.sql` - migrace (idempotentní, s RLS).
- `tests/free-day.rules.test.mjs`, `tests/free-day.db.test.mjs` - testy.

Upravené soubory (jen přidané řádky, nic se nepřepisovalo):

- `prisma/schema.prisma` - `FreeVisit` rozšířený (čtvrtletí, stav, kód, časy potvrzení a zrušení), nový `FreeDaySetting`.
- `scripts/migrate.mjs` - načte `prisma/sql/2026-11-30-free-day.sql` a pustí ho před buildem.
- `src/components/paper-diary/PDCoworkingDetail.tsx` - vložený `<FreeDayBooking />` pod hlavičku detailu.
- `src/app/profil/page.tsx` - `<MyFreeDays />` v pravém sloupci.
- `src/app/spravce/[slug]/page.tsx` - záložka Den zdarma, na ní schovaná spodní lišta „Uložit změny".
- `src/lib/email/templates.ts`, `src/lib/email/index.ts` - tři šablony (potvrzení členovi, zrušení členovi, oznámení coworkingu o rezervaci i zrušení).
- `src/lib/types.ts` - výhoda členství „Až 3 dny zdarma měsíčně v zapojených coworcích", `freeVisitsPerMonth: 3`.
- `src/app/ceniky/page.tsx` - otázka a odpověď o dnech zdarma, řádek u týmového plánu.
- `package.json` - `npm test`.

## Migrace

`prisma/sql/2026-11-30-free-day.sql`. Jde pustit opakovaně. Pouští se **sama při nasazení** (`npm run build` → `scripts/migrate.mjs`), ručně stačí vložit soubor do Supabase SQL Editoru. Na živé DB se nespouštěla. Ověřeno lokálně: staré schéma z `000ee0d` + migrace (i dvakrát po sobě) = nové schéma, `prisma migrate diff` mezi nimi nehlásí nic k dnešní funkci. Existující řádky `FreeVisit` (pokud nějaké jsou) dostanou čtvrtletí z měsíce, stav rezervováno a náhodný kód.

## Ověření

- `npx tsc --noEmit` 0 chyb, `npm run lint` 0 chyb (32 starých varování, žádné z nových souborů), `npm run build` exit 0 (lokální Postgres, zástupný Stripe klíč, migrace proběhla nad lokální DB).
- `npm test`: 11 testů pravidel (hranice měsíce, čtvrtletí, roku, Praha vs UTC včetně letního času, kapacita, propadlé a končící členství, okno rezervace, zrušená a nedostavil se). Testy nad DB (`FREE_DAY_TEST_DATABASE_URL=… npm test`, jen lokální DB): 9 testů, mezi nimi 8 lidí naráz o poslední místo (projde 1), kapacita 3 z 8, dvojklik 6x (1 rezervace), měsíční a čtvrtletní limit pod souběhem, zrušení vrátí místo, recepce jen jednou. **Kontrola testů:** s vypnutými zámky čtyři souběhové testy spadnou, takže opravdu hlídají souběh.
- V prohlížeči na lokálním serveru (lokální DB, e-maily do konzole): správce zapne den zdarma (kapacita 1) → člen rezervuje dnešek, dostane kód, e-mail jemu i správci → druhý den ve stejném coworku ukáže „už máte den zdarma ve 4. čtvrtletí, další od 1. 1. 2027" a server přímý POST odmítne 409 → čtvrtý coworking v prosinci „už máte všechny 3 dny" → jiný člen vidí plno, po konci členství „členství končí 10. 12." → neplatící vidí „výhoda placeného členství" a server vrací 403 bez založení profilu → správce nemůže nastavovat cizí coworking (403) → správce potvrdí příchod kódem (zadaným malými písmeny s pomlčkou) → člen v `/profil` zruší rezervaci, nárok na příští měsíc se vrátí z 0 na 1, e-mail o zrušení jemu i správci.

## Co zbývá

- Pavel: body 1, 3 a 5 rozhodnuté. Zbývá potvrdit 2, 4 a drobnosti z bodu 6.
- Před spuštěním: oslovit první coworky, aby den zdarma zapnuli (bez toho blok na detailu nikde neuvidíš).
- Později: připomínka den předem e-mailem, ruční zrušení rezervace správcem, přehled v `/admin`.
