import type { Metadata } from 'next';
import { pageMeta } from '@/lib/site';
import { PDLegalPage, PDLegalSection } from '@/components/paper-diary/PDLegalPage';
import { PD } from '@/components/paper-diary/tokens';
import { OPERATOR, OPERATOR_LEGAL } from '@/lib/operator';

export const metadata: Metadata = pageMeta({
  title: 'Zásady ochrany osobních údajů',
  description:
    'Jak na COWORKINGS.cz zpracováváme osobní údaje, cookies, marketing a práva subjektů údajů dle GDPR.',
  path: '/soukromi',
});

export default function PrivacyPage() {
  return (
    <PDLegalPage
      title="Zásady ochrany osobních údajů"
      handSubtitle="↘ tvoje data, naše pravidla"
      effectiveDate="3. listopadu 2026"
    >
      <PDLegalSection heading="1. Správce údajů">
        <p>
          Správcem osobních údajů je {OPERATOR_LEGAL}, která provozuje web{' '}
          <strong>COWORKINGS.cz</strong>.
        </p>
        <p style={{ marginTop: 10 }}>
          Kontakt ve věcech ochrany osobních údajů:{' '}
          <a href={`mailto:${OPERATOR.email}`} style={{ color: PD.coral, textDecoration: 'underline' }}>
            {OPERATOR.email}
          </a>. Správce nejmenoval pověřence pro ochranu osobních údajů.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="2. Jaké údaje zpracováváme">
        <ul style={{ paddingLeft: 20, margin: '8px 0', lineHeight: 1.7 }}>
          <li>identifikační a kontaktní údaje (jméno, e-mail, telefon),</li>
          <li>údaje o přihlášení a aktivitě v aplikaci,</li>
          <li>fakturační údaje a údaje o platbách (zpracovávané přes Stripe),</li>
          <li>technická data - IP adresa, typ prohlížeče, cookies,</li>
          <li>analytická data (Vercel Analytics, bez osobní identifikace),</li>
          <li>
            u zájemců o pozvánku před spuštěním: e-mail, zdroj návštěvy a parametry kampaně,
            otisk IP adresy a označení prohlížeče.
          </li>
        </ul>
      </PDLegalSection>

      <PDLegalSection heading="3. Účely zpracování">
        <p>
          Údaje zpracováváme za účelem plnění smlouvy (poskytování služby), vedení uživatelského
          účtu, fakturace, komunikace, zlepšování produktu a plnění zákonných povinností.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="4. Právní tituly">
        <p>
          Plnění smlouvy (čl. 6 odst. 1 písm. b GDPR), oprávněný zájem (zabezpečení a rozvoj služby),
          zákonná povinnost (účetnictví) a souhlas (marketingová komunikace, volitelné cookies).
        </p>
      </PDLegalSection>

      <PDLegalSection heading="5. Komu údaje předáváme">
        <p>Zpracovatelé, kteří pro nás službu technicky zajišťují:</p>
        <ul style={{ paddingLeft: 20, margin: '8px 0', lineHeight: 1.7 }}>
          <li>Vercel Inc. - hosting webu a měření návštěvnosti,</li>
          <li>Supabase - databáze a přihlašování, servery v EU (Irsko),</li>
          <li>Resend - rozesílání e-mailů (pozvánky, ověření adresy, reset hesla),</li>
          <li>Sentry - záznam chyb aplikace, zapojuje se jen při zapnutém monitoringu,</li>
          <li>Stripe - platby, jen u placených služeb,</li>
          <li>Google - mapa na stránce Mapa, a to jen po vašem souhlasu.</li>
        </ul>
        <p>
          Část těchto zpracovatelů sídlí ve Spojených státech (Vercel, Resend, Sentry, Stripe,
          Google). U těch, kteří jsou certifikovaní v rámci EU-US Data Privacy Framework, se
          předání opírá o rozhodnutí Evropské komise o odpovídající úrovni ochrany. U ostatních o
          standardní smluvní klauzule schválené Evropskou komisí. Kopii klauzulí vám na vyžádání
          pošleme.
        </p>
        <p>
          Co sami vyplníte do veřejného profilu coworkera nebo do inzerátu v marketplace, uvidí
          ostatní návštěvníci webu. Profil ani inzerát zakládat nemusíte, je to vaše volba.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="6. Doba uchování">
        <p>
          Údaje uchováváme po dobu trvání uživatelského účtu a dále po dobu stanovenou zákonem
          (zejména zákon o účetnictví, 10 let u daňových dokladů). E-mail zájemce o pozvánku
          uchováváme do spuštění webu, pak nejdéle 12 měsíců, nebo do chvíle, kdy nám napíšete, že
          ho máme smazat.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="7. Vaše práva">
        <p>
          Máte právo na přístup k údajům, opravu, výmaz, omezení zpracování, přenositelnost a
          vznesení námitky. Stížnost lze podat u Úřadu pro ochranu osobních údajů (www.uoou.cz).
        </p>
        <p style={{ marginTop: 10 }}>
          Tam, kde zpracování stojí na souhlasu, máte právo souhlas kdykoli odvolat. Zákonnost
          zpracování, které proběhlo před odvoláním, to nemění. Volbu u cookies přepnete odkazem{' '}
          <a href="/cookies" data-cc-open style={{ color: PD.coral, textDecoration: 'underline' }}>
            Nastavení cookies
          </a>{' '}
          v patičce každé stránky.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="8. Kontakt">
        <p>
          S dotazy ohledně ochrany údajů se obracejte na{' '}
          <a href={`mailto:${OPERATOR.email}`} style={{ color: PD.coral, textDecoration: 'underline' }}>
            {OPERATOR.email}
          </a>.
        </p>
      </PDLegalSection>
    </PDLegalPage>
  );
}
