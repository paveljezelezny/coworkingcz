import type { Metadata } from 'next';
import { pageMeta } from '@/lib/site';
import { PDLegalPage, PDLegalSection } from '@/components/paper-diary/PDLegalPage';
import { PD } from '@/components/paper-diary/tokens';
import { OPERATOR, OPERATOR_LEGAL } from '@/lib/operator';

export const metadata: Metadata = pageMeta({
  title: 'Zásady používání cookies',
  description:
    'Jaké cookies COWORKINGS.cz ukládá, jak dlouho vydrží a jak svou volbu kdykoli změnit.',
  path: '/cookies',
});

export default function CookiesPage() {
  const linkStyle = { color: PD.coral, textDecoration: 'underline' };
  const listStyle = { paddingLeft: 20, margin: '8px 0', lineHeight: 1.7 };
  return (
    <PDLegalPage
      title="Zásady používání cookies"
      handSubtitle="↘ jaké drobky pekáme"
      effectiveDate="3. listopadu 2026"
    >
      <PDLegalSection heading="1. Co jsou cookies">
        <p>
          Cookies jsou malé textové soubory, které se při návštěvě webu ukládají do vašeho zařízení.
          Drží vás přihlášené a pamatují si vaši volbu.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="2. Co web skutečně ukládá">
        <p>Tohle je celý výčet, nic dalšího do vašeho zařízení neukládáme.</p>
        <ul style={listStyle}>
          <li>
            <strong>next-auth.session-token</strong> (na HTTPS s předponou <code>__Secure-</code>)
            drží vaše přihlášení. Platnost 30 dní, nezbytná.
          </li>
          <li>
            <strong>next-auth.csrf-token</strong> a <strong>next-auth.callback-url</strong> chrání
            přihlašovací formulář a vracejí vás po přihlášení tam, odkud jste odešli. Platnost do
            zavření prohlížeče, nezbytné.
          </li>
          <li>
            <strong>invite_ok</strong> si pamatuje zadaný přístupový kód v období před spuštěním
            webu. Platnost 90 dní, nezbytná.
          </li>
          <li>
            <strong>cc_consent</strong> ukládá vaši volbu z lišty o cookies i datum, kdy jste ji
            udělali. Platnost 12 měsíců, nezbytná.
          </li>
        </ul>
        <p>
          Měření návštěvnosti a rychlosti webu (Vercel Analytics a Speed Insights) běží{' '}
          <strong>bez cookies</strong>. Nic se kvůli němu do vašeho zařízení neukládá.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="3. Obsah třetích stran">
        <ul style={listStyle}>
          <li>
            <strong>Mapa od Googlu</strong> na stránce Mapa. Bez vašeho souhlasu ji nenačítáme vůbec
            a neodejde kvůli ní na Google žádný požadavek. Po souhlasu si Google může uložit vlastní
            cookies, na které už vliv nemáme.
          </li>
        </ul>
        <p>
          Písma webu hostujeme sami, kvůli nim se na Google nechodí.
        </p>
        <p>
          Zásady Googlu:{' '}
          <a
            href="https://policies.google.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            style={linkStyle}
          >
            policies.google.com/privacy
          </a>
          .
        </p>
      </PDLegalSection>

      <PDLegalSection heading="4. Jak volbu změnit">
        <p>
          Kdykoli ji přepnete odkazem{' '}
          <a href="/cookies" data-cc-open style={linkStyle}>
            Nastavení cookies
          </a>
          , který je i v patičce každé stránky. Odvolat souhlas je stejně rychlé jako ho udělit a
          nemá to vliv na zákonnost zpracování, které proběhlo předtím. Po odvolání se mapa přestane
          načítat.
        </p>
        <p>
          Cookies můžete mazat a blokovat také v nastavení prohlížeče. Blokování nezbytných cookies
          ale znamená, že se na web nepřihlásíte.
        </p>
      </PDLegalSection>

      <PDLegalSection heading="5. Kdo cookies nastavuje a kontakt">
        <p>Cookies na webu COWORKINGS.cz nastavuje jeho provozovatel, {OPERATOR_LEGAL}.</p>
        <p style={{ marginTop: 10 }}>
          Dotazy směřujte na{' '}
          <a href={`mailto:${OPERATOR.email}`} style={linkStyle}>
            {OPERATOR.email}
          </a>
          .
        </p>
      </PDLegalSection>
    </PDLegalPage>
  );
}
