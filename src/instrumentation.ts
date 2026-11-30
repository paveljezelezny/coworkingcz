import * as Sentry from '@sentry/nextjs';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('../sentry.server.config');
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('../sentry.edge.config');
  }
}

// POZOR: na nainstalovaném Next 14.2.35 je tento export mrtvý kód - Next ten
// hook vůbec nezná a nikdy ho nezavolá. Zůstává tu jen jako příprava na
// upgrade na Next 15+, kde začne fungovat. Dokud běžíme na Next 14, hlásí se
// do Sentry pouze to, co má v kódu explicitní Sentry.captureException
// (dnes accept-transfer a Stripe webhook), všechno ostatní končí jako
// console.error ve Vercel logu. Co chybí k automatickému odchytávání:
//   1. next.config.js obalit withSentryConfig (build-time instrumentace
//      route handlerů a server komponent),
//   2. klientskou inicializaci (sentry.client.config.ts) + NEXT_PUBLIC_SENTRY_DSN,
//      jinak se chyby v prohlížeči nehlásí vůbec - proto je ani nevolají
//      src/app/error.tsx a global-error.tsx.
export const onRequestError = Sentry.captureRequestError;
