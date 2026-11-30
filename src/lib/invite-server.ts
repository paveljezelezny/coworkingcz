// Část invite helperů, která potřebuje Node runtime.
// Oddělené od src/lib/invite.ts schválně: ten importuje middleware běžící
// v Edge Runtime a import 'crypto' by tam Next hlásil jako nepodporovaný.

import { createHash } from 'crypto';

/** Hash IP přes SHA-256 - ukládáme do DB místo plain IP (GDPR-friendly). */
export function hashIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  return createHash('sha256').update(ip).digest('hex').slice(0, 32);
}
