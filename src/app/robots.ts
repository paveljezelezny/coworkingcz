import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

// robots.txt generovaný z kódu (dřív public/robots.txt).
//
// Co je povolené, platí pro všechny roboty stejně, včetně těch od AI
// vyhledávačů. Jsou vyjmenovaní jmenovitě, protože skupina pro konkrétního
// robota přebíjí skupinu "*", a tak je z jednoho místa vidět, že o citaci
// v ChatGPT, Perplexity, Copilotu ani Claudovi nás nepřipraví zapomenutý zákaz.
// Rozhodnutí: pouštíme i roboty, kteří sbírají data pro trénování (GPTBot,
// ClaudeBot, Google-Extended). Katalog jsou veřejné údaje o firmách a cílem
// je co největší dosah. Kdyby se to mělo změnit, stačí je vyndat z pole
// AI_SEARCH a dát jim vlastní pravidlo s disallow: '/'.
//
// Brána (pozvánka) se tady neřeší záměrně: kdyby robots.txt před spuštěním
// zakázal všechno, robot by neviděl noindex na pre-landingu a adresy by se
// mohly dostat do indexu naslepo, jen z odkazů.

const AI_SEARCH = [
  'OAI-SearchBot',   // ChatGPT Search, citace
  'ChatGPT-User',    // ChatGPT, načtení stránky na dotaz uživatele
  'GPTBot',          // OpenAI, trénování
  'PerplexityBot',   // Perplexity, index
  'Perplexity-User', // Perplexity, načtení na dotaz
  'ClaudeBot',       // Anthropic, crawling
  'Claude-User',     // Claude, načtení na dotaz
  'Claude-SearchBot',
  'Google-Extended', // Gemini, trénování a grounding (ne Googlebot)
  'Applebot-Extended',
  'bingbot',         // Bing, z něj bere Copilot i ChatGPT
];

const RULES = {
  allow: [
    '/',
    // Veřejné GET endpointy, ze kterých se v prohlížeči kreslí mapa a výpis
    // akcí. Bez nich vidí Googlebot po vykreslení na těch stránkách prázdno.
    // Pozor na $: kotví se na konec celé URL včetně query stringu.
    '/api/coworkings$',
    '/api/events',
  ],
  disallow: [
    '/api/',
    '/admin',
    '/spravce',
    '/profil',
  ],
};

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', ...RULES },
      { userAgent: AI_SEARCH, ...RULES },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
