# Navržené lessons — k ručnímu review a promoci do lessons.md

> Zapsáno autonomním během /recheck 2026-08-25. Tento soubor se NIKDY neinjektuje do agentů —
> projdi, uprav a přesuň do lessons.md, co má žít dál.

---

## Ověřuj fix na endpointu, který stránka skutečně volá
Tvrzení „stránka X filtruje Y" nestačí ověřit tím, že filtr někde v API existuje — P2 fix isActive přistál na /api/coworkings, ale katalog i mapa fetchují /api/admin/coworkings, takže fix byl rok obejitý. Při review vždy grepnout fetch/URL ve stránce a číst přesně ten handler.

> Added 2026-08-25 after /recheck on plan 8726470 found isActive filter bypassed by endpoint mismatch.

## tsc chyby nejdřív odšumět přes prisma generate, pak brát vážně
Se stale Prisma klientem hlásí tsc desítky falešných TS2347 a skutečné chyby zapadnou. Nejdřív `npx prisma generate`, pak číst zbytek: TS2339 na polích externího SDK po pinu API verze (Stripe dahlia: invoice.subscription, current_period_end) = reálný runtime drift, ne typový šum. S ignoreBuildErrors:true je ruční tsc jediná brzda.

> Added 2026-08-25 after /recheck on plan 8726470 found 10 real Stripe field-drift bugs hidden behind 70 stale-client errors.

## Odvozené finanční hodnoty nikdy nepočítá ani neposílá klient
Klientský calculateIban vyrobil neplatný IBAN a truthy garbage v DB umlčel správnou serverovou konverzi; PUT billing-profile nechal klienta přepsat čítač faktur. Pattern: IBAN, čísla faktur, částky, čítače odvozuje výhradně server a z klientského payloadu se ignorují.

> Added 2026-08-25 after /recheck on plan 8726470 found calculateIban + nextInvoiceNumber client-trust bugs.
