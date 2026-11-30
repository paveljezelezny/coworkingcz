// Testy dne zdarma nad skutečným Postgresem: souběh, kapacita, zrušení, recepce.
// NIKDY nespouštět proti produkční DB. Test tabulky FreeVisit/FreeDaySetting maže.
//
//   FREE_DAY_TEST_DATABASE_URL=postgresql://postgres@localhost:54329/cw_test \
//     node --test tests/free-day.db.test.mjs
//
// DB musí mít schéma (prisma db push + prisma/sql/2026-11-30-free-day.sql).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { bookFreeDay, cancelFreeDay, checkInFreeDay, markNoShow, FreeDayError } from '../src/lib/free-day/core.ts';

const URL_ = process.env.FREE_DAY_TEST_DATABASE_URL;
const skip = !URL_ || /supabase|pooler/.test(URL_) ? 'nastav FREE_DAY_TEST_DATABASE_URL na lokální DB' : false;
const db = skip ? null : new PrismaClient({ datasources: { db: { url: URL_ } } });

const NOW = new Date('2027-03-01T09:00:00Z'); // 1. 3. 2027 10:00 v Praze
const OK = { ok: true };
const profiles = [];

async function reset() {
  await db.freeVisit.deleteMany({});
  await db.freeDaySetting.deleteMany({});
}
async function setting(slug, dailyCapacity, enabled = true) {
  await db.freeDaySetting.upsert({ where: { coworkingSlug: slug }, update: { enabled, dailyCapacity }, create: { coworkingSlug: slug, enabled, dailyCapacity } });
}
// Rezervuje se vždy 2 dny předem (okno je 14 dní), 10:00 pražského času.
const nowFor = (day) => new Date(new Date(`${day}T09:00:00Z`).getTime() - 2 * 86400000);
const book = (profileId, coworkingSlug, day, entitlement = OK) =>
  bookFreeDay(db, { profileId, coworkingSlug, day, now: nowFor(day), entitlement });
async function settle(promises) {
  const r = await Promise.allSettled(promises);
  const ok = r.filter((x) => x.status === 'fulfilled').length;
  const reasons = r.filter((x) => x.status === 'rejected').map((x) => (x.reason instanceof FreeDayError ? x.reason.code : String(x.reason)));
  return { ok, reasons };
}

before(async () => {
  if (skip) return;
  for (let i = 0; i < 10; i++) {
    const id = `fdtest-${i}`;
    await db.user.upsert({ where: { id }, update: {}, create: { id, email: `${id}@test.local`, role: 'coworker' } });
    await db.coworkerProfile.upsert({ where: { userId: id }, update: {}, create: { id: `p-${id}`, userId: id, isPublic: false } });
    profiles.push(`p-${id}`);
  }
});
after(async () => { if (db) { await reset(); await db.$disconnect(); } });

test('poslední místo: 8 lidí naráz, kapacita 1 → projde právě jeden', { skip }, async () => {
  await reset();
  await setting('cw-a', 1);
  const { ok, reasons } = await settle(profiles.slice(0, 8).map((p) => book(p, 'cw-a', '2027-03-10')));
  assert.equal(ok, 1);
  assert.ok(reasons.every((r) => r === 'full'), reasons.join(','));
});

test('kapacita 3: 8 lidí naráz → projdou právě tři', { skip }, async () => {
  await reset();
  await setting('cw-a', 3);
  const { ok } = await settle(profiles.slice(0, 8).map((p) => book(p, 'cw-a', '2027-03-11')));
  assert.equal(ok, 3);
  assert.equal(await db.freeVisit.count({ where: { coworkingSlug: 'cw-a' } }), 3);
});

test('dvojklik: stejný požadavek 6x naráz → jedna rezervace', { skip }, async () => {
  await reset();
  await setting('cw-a', 10);
  const { ok } = await settle(Array.from({ length: 6 }, () => book(profiles[0], 'cw-a', '2027-03-12')));
  assert.equal(ok, 1);
});

test('měsíční limit pod souběhem: 2 už má, 4 různé coworky naráz → projde jen 1', { skip }, async () => {
  await reset();
  for (const s of ['cw-a', 'cw-b', 'cw-c', 'cw-d', 'cw-e', 'cw-f']) await setting(s, 5);
  await book(profiles[1], 'cw-a', '2027-03-02');
  await book(profiles[1], 'cw-b', '2027-03-03');
  const { ok, reasons } = await settle([
    book(profiles[1], 'cw-c', '2027-03-20'),
    book(profiles[1], 'cw-d', '2027-03-21'),
    book(profiles[1], 'cw-e', '2027-03-22'),
    book(profiles[1], 'cw-f', '2027-03-23'),
  ]);
  assert.equal(ok, 1);
  assert.ok(reasons.every((r) => r === 'month_limit'), reasons.join(','));
});

test('čtvrtletí v jednom coworku pod souběhem: 4 dny naráz → projde 1', { skip }, async () => {
  await reset();
  await setting('cw-a', 5);
  const { ok, reasons } = await settle(['2027-03-05', '2027-03-06', '2027-03-07', '2027-03-08'].map((d) => book(profiles[2], 'cw-a', d)));
  assert.equal(ok, 1);
  assert.ok(reasons.every((r) => r === 'quarter_limit'), reasons.join(','));
});

test('vypnutý coworking a propadlé členství nejdou zarezervovat', { skip }, async () => {
  await reset();
  await setting('cw-a', 5, false);
  await assert.rejects(book(profiles[3], 'cw-a', '2027-03-10'), (e) => e.code === 'disabled');
  await setting('cw-a', 5, true);
  await assert.rejects(
    book(profiles[3], 'cw-a', '2027-03-10', { ok: false, reason: 'membership_ends', message: 'x' }),
    (e) => e.code === 'membership_ends'
  );
  assert.equal(await db.freeVisit.count(), 0);
});

test('zrušení uvolní místo i limit; zrušit cizí nejde', { skip }, async () => {
  await reset();
  await setting('cw-a', 1);
  const v = await book(profiles[4], 'cw-a', '2027-03-15');
  await assert.rejects(book(profiles[5], 'cw-a', '2027-03-15'), (e) => e.code === 'full');
  await assert.rejects(
    cancelFreeDay(db, { visitId: v.id, profileId: profiles[5], actorId: 'x', isSuperAdmin: false, now: NOW }),
    (e) => e.code === 'not_found'
  );
  await cancelFreeDay(db, { visitId: v.id, profileId: profiles[4], actorId: 'fdtest-4', isSuperAdmin: false, now: NOW });
  await book(profiles[5], 'cw-a', '2027-03-15');
  // stejný člen si po zrušení může zarezervovat znovu stejný coworking ve stejném čtvrtletí
  await book(profiles[4], 'cw-a', '2027-03-16');
});

test('recepce: potvrzení jen v den návštěvy a jen jednou; nedostavil se až po dni', { skip }, async () => {
  await reset();
  await setting('cw-a', 5);
  const v = await book(profiles[6], 'cw-a', '2027-03-01'); // dnes
  const later = await book(profiles[7], 'cw-a', '2027-03-20');
  const ent = async () => OK;
  await assert.rejects(checkInFreeDay(db, { coworkingSlug: 'cw-b', code: v.code, actorId: 'm', now: NOW, memberEntitled: ent }), (e) => e.code === 'not_found');
  await assert.rejects(checkInFreeDay(db, { coworkingSlug: 'cw-a', code: later.code, actorId: 'm', now: NOW, memberEntitled: ent }), (e) => e.code === 'early');
  await assert.rejects(
    checkInFreeDay(db, { coworkingSlug: 'cw-a', code: v.code, actorId: 'm', now: NOW, memberEntitled: async () => ({ ok: false, reason: 'not_member', message: 'x' }) }),
    (e) => e.code === 'not_member'
  );
  const { ok } = await settle(Array.from({ length: 3 }, () => checkInFreeDay(db, { coworkingSlug: 'cw-a', code: v.code, actorId: 'm', now: NOW, memberEntitled: ent })));
  assert.equal(ok, 1);
  assert.equal((await db.freeVisit.findUnique({ where: { id: v.id } })).status, 'checked_in');
  // potvrzenou nejde zrušit
  await assert.rejects(cancelFreeDay(db, { visitId: v.id, profileId: profiles[6], actorId: 'x', isSuperAdmin: false, now: NOW }), (e) => e.code === 'bad_status');
  // nedostavil se: v den návštěvy ještě ne, den po ano
  await assert.rejects(markNoShow(db, { coworkingSlug: 'cw-a', visitId: later.id, actorId: 'm', now: new Date('2027-03-20T12:00:00Z') }), (e) => e.code === 'early');
  await markNoShow(db, { coworkingSlug: 'cw-a', visitId: later.id, actorId: 'm', now: new Date('2027-03-21T12:00:00Z') });
  // nevyužitou (nedostavil se) nejde zrušit a limit čerpá
  await assert.rejects(cancelFreeDay(db, { visitId: later.id, profileId: profiles[7], actorId: 'x', isSuperAdmin: false, now: NOW }), (e) => e.code === 'bad_status');
});

test('pojistka v DB: částečný unikátní index nepustí druhý den ve stejném čtvrtletí', { skip }, async () => {
  await reset();
  const mk = (id, day, status = 'booked') => db.freeVisit.create({ data: { id, profileId: profiles[8], coworkingSlug: 'cw-a', visitDate: new Date(`${day}T00:00:00Z`), year: 2027, month: 3, quarter: 1, status, code: id.toUpperCase() } });
  await mk('ix1aaaa', '2027-03-02', 'cancelled');
  await mk('ix2aaaa', '2027-03-03');
  await assert.rejects(mk('ix3aaaa', '2027-03-04'), (e) => e.code === 'P2002');
});

test('období zdarma pod souběhem: neplatící 4 coworky naráz → projde jen 1, zrušení nárok vrátí', { skip }, async () => {
  await reset();
  const PROMO = { ok: true, kind: 'promo', promoUntil: '2027-03-31' };
  for (const s of ['cw-a', 'cw-b', 'cw-c', 'cw-d']) await setting(s, 5);
  const { ok, reasons } = await settle([
    book(profiles[9], 'cw-a', '2027-03-10', PROMO),
    book(profiles[9], 'cw-b', '2027-03-11', PROMO),
    book(profiles[9], 'cw-c', '2027-03-12', PROMO),
    book(profiles[9], 'cw-d', '2027-03-13', PROMO),
  ]);
  assert.equal(ok, 1);
  assert.ok(reasons.every((r) => r === 'promo_used'), reasons.join(','));
  const v = await db.freeVisit.findFirst({ where: { profileId: profiles[9] } });
  await cancelFreeDay(db, { visitId: v.id, profileId: profiles[9], actorId: 'x', isSuperAdmin: false, now: NOW });
  await book(profiles[9], 'cw-d', '2027-03-14', PROMO);
});
