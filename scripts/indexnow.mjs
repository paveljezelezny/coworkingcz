#!/usr/bin/env node
// IndexNow: pošle adresy ze živé sitemapy Bingu (api.indexnow.org, sdílí se
// dál s Yandexem, Naverem aj.) a Seznamu (search.seznam.cz/indexnow).
//
// Použití (z coworkings-cz/):
//   node scripts/indexnow.mjs --dry-run        jen vypíše, co by poslal
//   node scripts/indexnow.mjs                  pošle celou sitemapu
//   node scripts/indexnow.mjs https://www.coworkings.cz/coworking/xyz ...
//                                              pošle jen vyjmenované adresy
//
// Klíč není tajný: musí ležet veřejně na https://www.coworkings.cz/<klíč>.txt
// (soubor v public/, brána ho pouští, protože cesta obsahuje tečku).
// Posílat jen adresy, které se opravdu změnily. Celou sitemapu jen v den
// spuštění, ne opakovaně.

const HOST = 'www.coworkings.cz';
const KEY = 'ff4ac27afc213f18b6282e6969537a50';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;
const ENDPOINTS = ['https://api.indexnow.org/indexnow', 'https://search.seznam.cz/indexnow'];

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
let urls = args.filter((a) => a.startsWith('https://'));
const fromSitemap = urls.length === 0;

// Klíč musí být venku dřív, než ho vyhledávače půjdou ověřit.
const keyRes = await fetch(KEY_LOCATION);
const keyBody = (await keyRes.text()).trim();
if (keyRes.status !== 200 || keyBody !== KEY) {
  console.error(`Klíč na ${KEY_LOCATION} nesedí (HTTP ${keyRes.status}). Nejdřív nasadit.`);
  process.exit(1);
}

if (urls.length === 0) {
  const xml = await (await fetch(`https://${HOST}/sitemap.xml`)).text();
  urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
}
urls = [...new Set(urls)].filter((u) => new URL(u).host === HOST);

console.log(`${urls.length} adres pro ${HOST}`);
if (fromSitemap && urls.length < 20) {
  console.error('Sitemapa má méně než 20 adres. Je brána opravdu vypnutá a nasazená? Končím.');
  process.exit(1);
}
if (dryRun) {
  urls.forEach((u) => console.log('  ' + u));
  process.exit(0);
}

const body = JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList: urls });
let failed = false;
for (const ep of ENDPOINTS) {
  const res = await fetch(ep, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body,
  });
  // 200 a 202 = přijato (ne zaindexováno). 403 = klíč nesedí, 422 = adresy mimo host.
  const ok = res.status === 200 || res.status === 202;
  if (!ok) failed = true;
  console.log(`${ep}: HTTP ${res.status}${ok ? ' přijato' : ' ' + (await res.text()).slice(0, 200)}`);
}
process.exit(failed ? 1 : 0);
