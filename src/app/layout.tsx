import type { Metadata } from 'next';
import './globals.css';
import { FONT_VARIABLES } from './fonts';
import SessionProvider from '@/components/SessionProvider';
import { ChromeGate } from '@/components/paper-diary/ChromeGate';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { OPERATOR } from '@/lib/operator';
import { SITE_NAME, SITE_URL } from '@/lib/site';

// Výchozí metadata. Záměrně bez canonical: kanonická adresa se nedědí bezpečně
// (stránka bez vlastní by se hlásila jako homepage), takže si ji každá veřejná
// stránka nastavuje sama. Náhled pro sdílení je app/opengraph-image.tsx.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: `${SITE_NAME} - katalog coworkingů v České republice`,
  description:
    'Katalog coworkingových prostor v České republice: adresy, vybavení, kontakty a ceníky. Praha, Brno, Ostrava, Olomouc, Plzeň a další města.',
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME }],
  creator: SITE_NAME,
  publisher: OPERATOR.name,
  robots: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  // Ověření vlastnictví pro Search Console a Bing Webmaster Tools. Kódy nejsou
  // tajné; nastavují se ve Vercelu a bez nich se značky prostě nevypíšou.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { 'msvalidate.01': process.env.BING_SITE_VERIFICATION } : undefined,
  },
  openGraph: {
    type: 'website',
    locale: 'cs_CZ',
    url: SITE_URL,
    siteName: SITE_NAME,
    title: `${SITE_NAME} - katalog coworkingů v České republice`,
    description: 'Coworkingy v Česku na jednom místě: adresy, vybavení, kontakty a ceníky.',
  },
  twitter: {
    card: 'summary_large_image',
  },
};

// JSON-LD strukturovaná data - Organization + WebSite se SearchAction
const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/logo-kings.png`,
      description: 'Katalog coworkingových prostor v České republice.',
      // Provozovatel podle obchodního rejstříku, viz src/lib/operator.ts.
      parentOrganization: {
        '@type': 'Organization',
        name: OPERATOR.name,
        taxID: OPERATOR.dic,
        identifier: OPERATOR.ico,
        address: {
          '@type': 'PostalAddress',
          streetAddress: OPERATOR.street,
          addressLocality: 'Praha',
          postalCode: '130 00',
          addressCountry: 'CZ',
        },
      },
      contactPoint: {
        '@type': 'ContactPoint',
        email: OPERATOR.email,
        contactType: 'customer support',
        areaServed: ['CZ', 'SK'],
        availableLanguage: ['Czech'],
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}#website`,
      url: SITE_URL,
      name: SITE_NAME,
      inLanguage: 'cs-CZ',
      publisher: { '@id': `${SITE_URL}#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${SITE_URL}/coworkingy?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
  ],
};

const CONSENT_INIT = `
(function () {
  window.dataLayer = window.dataLayer || [];
  function gtag() { dataLayer.push(arguments); }

  var CONSENT_VERSION = 2; // drz v syncu s CONFIG.version v public/cookie-banner.js

  var stored = null;
  try {
    var m = document.cookie.match(/(?:^|; )cc_consent=([^;]*)/);
    if (m) stored = JSON.parse(decodeURIComponent(m[1]));
    if (stored && stored.v !== CONSENT_VERSION) stored = null; // zmena verze => znovu se ptat
  } catch (e) { stored = null; }
  var cat = (stored && stored.cat) || {};

  function s(granted) { return granted ? 'granted' : 'denied'; }

  gtag('consent', 'default', {
    analytics_storage:       s(cat.analytics),
    functionality_storage:   s(cat.preferences),
    personalization_storage: s(cat.preferences),
    security_storage:        'granted',
    wait_for_update: 500
  });
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="cs" className={FONT_VARIABLES}>
      <head>
        <meta charSet="utf-8" />
        {/* Consent init musi byt prvni script v head: nastavuje vychozi stav
            souhlasu synchronne z cookie, drive nez se cokoli treti strany nacte. */}
        <script dangerouslySetInnerHTML={{ __html: CONSENT_INIT }} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="stylesheet" href="/cookie-banner.css" />
        <script
          type="application/ld+json"
          // JSON-LD pro vyhledávače
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="flex flex-col min-h-screen">
        <SessionProvider>
          <ChromeGate>{children}</ChromeGate>
        </SessionProvider>
        <Analytics />
        <SpeedInsights />
        <script src="/cookie-banner.js" defer />
      </body>
    </html>
  );
}
