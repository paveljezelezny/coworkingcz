# Replan Lessons Learned

> Curated guidance. Both /replan and /recheck inject this file into every subagent prompt
> (wrapped with context-marking tags). Keep entries short and concrete. Remove entries that
> no longer apply.

---

## Prisma migrace a RLS na Supabase
Prisma migrate nezapíná RLS na nově vytvořených tabulkách - Supabase je pak flagne jako kriticky exponované přes PostgREST (anon klíč). Po každé Prisma migraci, která přidává tabulku, spustit Supabase security advisors a zapnout RLS bez policies (projektový pattern pro Prisma-only přístup; Prisma se připojuje jako owner role a RLS ho neomezuje).

> Added 2026-06-10 after /recheck on plan 628e70b found rls_disabled_in_public on ClaimAuditLog + Invitation.

## Idempotenční abort není chyba
Když transakce abortuje kvůli idempotenci (replay, dvojklik, e-mail prefetch - např. token claim vrátí count 0), NEmapovat na generickou error hlášku. Uživatel opakující už úspěšnou akci má vidět úspěch/informaci, ne "selhalo". V catch bloku rozlišit chybu podle typu/message.

> Added 2026-07-07 after /recheck on plan 8726470 found double-click UX bug in accept-transfer.

## Existence-check jedné tabulky jako proxy schématu
Runtime DDL runner, který early-returnuje na existenci jedné tabulky, nikdy nespustí později přidané CREATE/ALTER statementy na existující DB. Nové DDL musí vždy i do explicitní migrace; při review runtime DDL runnerů zkontrolovat, co early-return přeskakuje.

> Added 2026-07-07 after /recheck on plan 8726470 found ensure-tables.ts timebomb.

## Ověřuj fix na endpointu, který stránka skutečně volá
Tvrzení „stránka X filtruje Y" nestačí ověřit tím, že filtr někde v API existuje - P2 fix isActive přistál na /api/coworkings, ale katalog i mapa fetchovaly /api/admin/coworkings, takže fix byl rok obejitý. Při review vždy grepnout fetch/URL ve stránce a číst přesně ten handler.

> Added 2026-08-25, promoted 2026-11-03. Stejná třída se vrátila: migrate-indexes zakládá COW.OS tabulky vlastním DDL bez RLS, zatímco ensure-tables RLS zapíná. Jedna oprava na jedné cestě nestačí, hledej druhou cestu.

## tsc chyby nejdřív odšumět přes prisma generate, pak brát vážně
Se stale Prisma klientem hlásí tsc desítky falešných TS2347 a skutečné chyby zapadnou. Nejdřív `npx prisma generate`, pak číst zbytek: TS2339 na polích externího SDK po pinu API verze (Stripe dahlia: invoice.subscription, current_period_end) = reálný runtime drift, ne typový šum.

> Added 2026-08-25, promoted 2026-11-03.

## Odvozené finanční hodnoty nikdy nepočítá ani neposílá klient
Klientský calculateIban vyrobil neplatný IBAN a truthy garbage v DB umlčel správnou serverovou konverzi; PUT billing-profile nechal klienta přepsat čítač faktur. Pattern: IBAN, čísla faktur, částky, čítače odvozuje výhradně server a z klientského payloadu se ignorují.

> Added 2026-08-25, promoted 2026-11-03.

## Výmysl v defaultu factory se nedá najít grepem hodnoty
Katalog publikoval 78 reálným firmám cenu 99 Kč/h a 114 firmám otevírací dobu 8-20, ale `grep "hourly: 99"` vrátil nulu: hodnoty byly v defaultech `createCoworking()` a tiše se propisovaly do každého záznamu bez přepisu. Při auditu datových souborů čti nejdřív factory a defaulty, pak teprve řádky, a počítej záznamy BEZ přepisu (`122 - počet přepisů`), ne výskyty hodnoty.

> Added 2026-11-03 after /recheck on plan dbb9b2e.

## Fakta o světě patří do verzovaných dat, ne jen do DB overridu
Zavřené coworkingy byly skryté jen přes `CoworkingEdit.isActive`, zatímco API má `catch { serve static data as-is }`. Jedno zaváhání DB a osm zavřených podniků je zpátky ve veřejném katalogu. Co je trvalý fakt (podnik zavřel), patří do statických dat jako podlaha; DB override ať to umí přebít nahoru, ne dolů.

> Added 2026-11-03 after /recheck on plan dbb9b2e.
