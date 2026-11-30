// Testy pravidel dne zdarma (čisté funkce, bez DB).
// Spuštění: node --test tests/free-day.rules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateBooking, checkEntitlement, pragueDay, periodOf, addDays, remainingInMonth, isValidDay, promoUsed,
} from '../src/lib/free-day/core.ts';

const OK = { ok: true };
const ON = { enabled: true, dailyCapacity: 2 };
// "dnes" je výchozí 5 dní před návštěvou (v okně 14 dní), pokud ho test nezadá
const base = (over = {}) => ({
  day: '2027-03-10', coworkingSlug: 'a', setting: ON,
  takenThatDay: 0, entitlement: OK, mine: [], ...over,
  today: over.today ?? addDays(over.day ?? '2027-03-10', -5),
});
const v = (coworkingSlug, day, status = 'booked') => ({ coworkingSlug, day, status });
const reason = (r) => (r.ok ? 'ok' : r.reason);

test('Praha: den se počítá v Europe/Prague, ne v UTC', () => {
  // 31. 12. 23:30 UTC = 1. 1. 00:30 v Praze (zima, +1)
  assert.equal(pragueDay(new Date('2026-12-31T23:30:00Z')), '2027-01-01');
  assert.equal(pragueDay(new Date('2026-12-31T22:59:00Z')), '2026-12-31');
  // léto (+2): 30. 6. 22:30 UTC = 1. 7. 00:30
  assert.equal(pragueDay(new Date('2027-06-30T22:30:00Z')), '2027-07-01');
  assert.equal(pragueDay(new Date('2027-06-30T21:59:00Z')), '2027-06-30');
});

test('období: měsíc, čtvrtletí, rok', () => {
  assert.deepEqual(periodOf('2027-03-31'), { year: 2027, month: 3, quarter: 1 });
  assert.deepEqual(periodOf('2027-04-01'), { year: 2027, month: 4, quarter: 2 });
  assert.deepEqual(periodOf('2027-12-31'), { year: 2027, month: 12, quarter: 4 });
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(isValidDay('2027-02-29'), false);
  assert.equal(isValidDay('2028-02-29'), true);
});

test('měsíc: nejvýš 3 dny napříč coworky, hranice měsíce podle data návštěvy', () => {
  const mine = [v('a', '2027-03-02'), v('b', '2027-03-05'), v('c', '2027-03-09')];
  assert.equal(reason(evaluateBooking(base({ coworkingSlug: 'd', day: '2027-03-31', mine }))), 'month_limit');
  // 1. dubna je nový měsíc (a nové čtvrtletí)
  assert.equal(reason(evaluateBooking(base({ coworkingSlug: 'd', day: '2027-04-01', mine }))), 'ok');
  // zrušená rezervace limit nečerpá
  const withCancel = [v('a', '2027-03-02'), v('b', '2027-03-05'), v('c', '2027-03-09', 'cancelled')];
  assert.equal(reason(evaluateBooking(base({ coworkingSlug: 'd', day: '2027-03-20', mine: withCancel }))), 'ok');
  // nedostavil se limit čerpá
  const withNoShow = [v('a', '2027-03-02'), v('b', '2027-03-05'), v('c', '2027-03-09', 'no_show')];
  assert.equal(reason(evaluateBooking(base({ coworkingSlug: 'd', day: '2027-03-20', mine: withNoShow }))), 'month_limit');
  assert.equal(remainingInMonth(withCancel, '2027-03-20'), 1);
});

test('stejný coworking: 1x za čtvrtletí, ne 2x za měsíc', () => {
  const mine = [v('a', '2027-01-05')];
  assert.equal(reason(evaluateBooking(base({ day: '2027-01-20', mine }))), 'quarter_limit');
  assert.equal(reason(evaluateBooking(base({ day: '2027-03-31', mine }))), 'quarter_limit');
  // hranice čtvrtletí: 1. 4. už jde
  assert.equal(reason(evaluateBooking(base({ day: '2027-04-01', mine }))), 'ok');
  // jiný cowork ve stejném čtvrtletí jde
  assert.equal(reason(evaluateBooking(base({ coworkingSlug: 'b', day: '2027-01-20', mine }))), 'ok');
  const msg = evaluateBooking(base({ day: '2027-01-20', mine }));
  assert.match(msg.message, /od 1\. 4\. 2027/);
});

test('stejný coworking: nejvýš 3x za kalendářní rok', () => {
  const mine = [v('a', '2027-01-05'), v('a', '2027-04-05', 'checked_in'), v('a', '2027-07-05', 'no_show')];
  assert.equal(reason(evaluateBooking(base({ day: '2027-10-10', mine }))), 'year_limit');
  // nový rok = nový strop (a nové čtvrtletí)
  assert.equal(reason(evaluateBooking(base({ day: '2028-01-03', mine }))), 'ok');
  // zrušená z roku se nepočítá
  const one = [v('a', '2027-01-05'), v('a', '2027-04-05', 'cancelled'), v('a', '2027-07-05')];
  assert.equal(reason(evaluateBooking(base({ day: '2027-10-10', mine: one }))), 'ok');
});

test('rok: hranice 31. 12. / 1. 1.', () => {
  const mine = [v('a', '2026-12-31')];
  assert.equal(reason(evaluateBooking(base({ day: '2027-01-01', mine }))), 'ok');
});

test('kapacita: plný den nejde, poslední místo jde', () => {
  assert.equal(reason(evaluateBooking(base({ takenThatDay: 1 }))), 'ok');
  assert.equal(reason(evaluateBooking(base({ takenThatDay: 2 }))), 'full');
});

test('vypnutý coworking a chybějící nastavení', () => {
  assert.equal(reason(evaluateBooking(base({ setting: { enabled: false, dailyCapacity: 5 } }))), 'disabled');
  assert.equal(reason(evaluateBooking(base({ setting: null }))), 'disabled');
});

test('okno rezervace: dnes až dnes+14, ne minulost', () => {
  const w = (o) => base({ today: '2027-03-01', ...o });
  assert.equal(reason(evaluateBooking(w({ day: '2027-03-01' }))), 'ok');
  assert.equal(reason(evaluateBooking(w({ day: '2027-02-28' }))), 'past');
  assert.equal(reason(evaluateBooking(w({ day: '2027-03-15' }))), 'ok');
  assert.equal(reason(evaluateBooking(w({ day: '2027-03-16' }))), 'too_far');
  assert.equal(reason(evaluateBooking(w({ day: '2027-02-30' }))), 'invalid_date');
});

test('jeden den zdarma na den', () => {
  assert.equal(reason(evaluateBooking(base({ coworkingSlug: 'b', mine: [v('a', '2027-03-10')] }))), 'same_day');
});

test('nárok: propadlé členství, členství končící před návštěvou, správce', () => {
  const e = (o) => reason(checkEntitlement({
    day: '2027-03-10', loggedIn: true, paidNow: true, tierActiveNow: true, membershipEnd: null, openUntil: null, ...o,
  }));
  assert.equal(e({ loggedIn: false }), 'not_logged_in');
  assert.equal(e({ paidNow: false, tierActiveNow: false }), 'not_member');
  // končí 9. 3. večer pražského času → 10. 3. už neplatí
  assert.equal(e({ membershipEnd: new Date('2027-03-09T20:00:00Z') }), 'membership_ends');
  // končí v den návštěvy → platí
  assert.equal(e({ membershipEnd: new Date('2027-03-10T08:00:00Z') }), 'ok');
  // 9. 3. 23:30 UTC = 10. 3. 00:30 v Praze → platí
  assert.equal(e({ membershipEnd: new Date('2027-03-09T23:30:00Z') }), 'ok');
  // správce coworkingu / super_admin: placený přístup bez tieru
  assert.equal(e({ tierActiveNow: false }), 'ok');
  // volitelné období zdarma pro všechny přihlášené
  assert.equal(e({ paidNow: false, tierActiveNow: false, openUntil: '2027-02-02', day: '2027-02-02' }), 'ok');
  assert.equal(e({ paidNow: false, tierActiveNow: false, openUntil: '2027-02-02', day: '2027-02-03' }), 'not_member');
  // nárok se propíše do vyhodnocení rezervace
  assert.equal(reason(evaluateBooking(base({ entitlement: { ok: false, reason: 'not_member', message: 'x' } }))), 'not_member');
});

test('období zdarma do 2. 2. 2027: neplatící má jediný den celkem', () => {
  const ent = (o) => checkEntitlement({
    loggedIn: true, paidNow: false, tierActiveNow: false, membershipEnd: null, openUntil: '2027-02-02', ...o,
  });
  // neplatící: do 2. 2. včetně promo, 3. 2. už ne
  assert.deepEqual(ent({ day: '2027-02-02' }), { ok: true, kind: 'promo', promoUntil: '2027-02-02' });
  assert.equal(reason(ent({ day: '2027-02-03' })), 'not_member');
  // platící má plná pravidla (kind paid), i v období zdarma
  assert.equal(ent({ day: '2026-12-10', paidNow: true, tierActiveNow: true }).kind, 'paid');
  // platící, kterému členství před návštěvou skončí: v období zdarma spadne do promo
  assert.equal(ent({ day: '2027-01-10', paidNow: true, tierActiveNow: true, membershipEnd: new Date('2026-12-20T12:00:00Z') }).kind, 'promo');
  assert.equal(reason(ent({ day: '2027-02-10', paidNow: true, tierActiveNow: true, membershipEnd: new Date('2026-12-20T12:00:00Z') })), 'membership_ends');

  const promo = ent({ day: '2026-12-10' });
  const b = (o) => base({ entitlement: promo, ...o });
  // první den jde
  assert.equal(reason(evaluateBooking(b({ day: '2026-12-10' }))), 'ok');
  // druhý den jinde ani v jiném měsíci ne (přes přelom roku)
  assert.equal(reason(evaluateBooking(b({ day: '2027-01-15', coworkingSlug: 'b', mine: [v('a', '2026-12-10')] }))), 'promo_used');
  assert.match(evaluateBooking(b({ day: '2027-01-15', coworkingSlug: 'b', mine: [v('a', '2026-12-10')] })).message, /Do 2\. 2\. 2027/);
  // nedostavil se čerpá, zrušená vrací
  assert.equal(reason(evaluateBooking(b({ day: '2027-01-15', mine: [v('a', '2026-12-10', 'no_show')] }))), 'promo_used');
  assert.equal(reason(evaluateBooking(b({ day: '2027-01-15', mine: [v('a', '2026-12-10', 'cancelled')] }))), 'ok');
  assert.equal(promoUsed([v('a', '2026-12-10', 'cancelled'), v('b', '2026-12-11', 'checked_in')], '2027-02-02'), 1);
});
