/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // Image Optimizer je vypnuty zamerne. Next 14.2.35 na nem ma dve kriticke
    // zranitelnosti (AVIF a SVG) a pro rade 14 uz nevyjde patch. V projektu se
    // next/image pouziva jen na jedne admin strance (admin/zadosti), zbytek webu
    // kresli obrazky pres <img>, takze vypnuti optimizeru nic verejneho nezhorsi
    // a odrizne celou tu plochu utoku.
    // Az projekt prejde na Next 16.4.4+, tento radek se muze zrusit.
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: '**' },
    ],
  },
  // Typove chyby build zastavi. Driv tu bylo ignoreBuildErrors: true, takze se
  // dalo nasadit neco, co se neprelozi - presne to maskovalo chyby, ktere nasel
  // audit. Prisma client se generuje v build skriptu pred next build a uz nesmi
  // selhat tise, takze duvod pro vyjimku zmizel.
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  experimental: {
    // Increase body size limit so compressed photo JSON can be saved (default is 1mb)
    serverActions: {
      bodySizeLimit: '8mb',
    },
    // Sentry: aktivuje src/instrumentation.ts (na Next 15+ už netřeba)
    instrumentationHook: true,
  },
}

module.exports = nextConfig
