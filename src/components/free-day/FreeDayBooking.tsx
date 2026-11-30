'use client';

// Den zdarma na detailu coworkingu. Načítá se klientsky, takže detail zůstává
// staticky generovaný (ISR) a bez zapnutého dne zdarma se nevykreslí nic.
// Pravidla hlídá server (/api/free-days), tady se jen ukazují.

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PD, PD_FONT_DISPLAY, PD_FONT_HAND, PD_FONT_MONO } from '@/components/paper-diary/tokens';

interface Day { date: string; free: number; ok: boolean; reason: string | null; message: string | null }
interface Availability {
  enabled: boolean;
  capacity?: number;
  loggedIn?: boolean;
  remainingThisMonth?: number | null;
  promo?: { until: string; remaining: number } | null;
  horizonDays?: number;
  days?: Day[];
  myHere?: Array<{ id: string; date: string; code: string }>;
}

const WEEKDAY = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'];
const dayLabel = (d: string) => `${+d.slice(8, 10)}. ${+d.slice(5, 7)}. ${d.slice(0, 4)}`;
const weekday = (d: string) => WEEKDAY[new Date(`${d}T12:00:00Z`).getUTCDay()];

// Důvody, které platí pro všechny dny stejně: ukážeme je jednou nahoře.
const GLOBAL_REASONS = new Set(['not_logged_in', 'not_member', 'promo_used']);

export function FreeDayBooking({ slug, publicSlug }: { slug: string; publicSlug?: string }) {
  const [data, setData] = useState<Availability | null>(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [booked, setBooked] = useState<{ date: string; code: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/free-days/availability?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' });
      if (!res.ok) { setData({ enabled: false }); return; }
      setData(await res.json());
    } catch {
      setData({ enabled: false });
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  if (!data?.enabled) return null;

  const days = data.days ?? [];
  // Celoplošný důvod jen tehdy, když platí pro všechny dny (např. na přelomu
  // období zdarma můžou být dřívější dny volné a pozdější ne).
  const globalBlock = days.length > 0 && days.every((d) => d.reason && GLOBAL_REASONS.has(d.reason))
    ? days.find((d) => d.reason !== 'not_logged_in') ?? days[0]
    : undefined;
  const horizon = data.horizonDays ?? 14;
  const sel = days.find((d) => d.date === selected) ?? null;
  const allBlocked = days.length > 0 && days.every((d) => !d.ok);
  // Nejčastější důvody, proč nejde žádný den (nejvýš tři různé hlášky)
  const blockedReasons = Array.from(new Set(days.map((d) => d.message).filter((m): m is string => !!m))).slice(0, 3);
  const loginHref = `/prihlaseni?callbackUrl=${encodeURIComponent(`/coworking/${publicSlug ?? slug}`)}`;

  async function book() {
    if (!sel?.ok) return;
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/free-days', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, date: sel.date }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setError(json.error || 'Rezervace se nepovedla.'); await load(); return; }
      setBooked({ date: json.visit.date, code: json.visit.code });
      setSelected(null);
      setOpen(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    if (!confirm('Opravdu zrušit rezervaci dne zdarma?')) return;
    setBusy(true); setError('');
    try {
      const res = await fetch(`/api/free-days/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setError(json.error || 'Zrušení se nepovedlo.');
      setBooked(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  const btnPrimary: React.CSSProperties = {
    padding: '12px 20px', background: PD.moss, color: PD.paperWhite, border: `1.5px solid ${PD.ink}`,
    fontSize: 14, fontWeight: 600, cursor: 'pointer', boxShadow: `3px 3px 0 ${PD.ink}`, textDecoration: 'none', display: 'inline-block',
  };

  return (
    <section
      aria-labelledby="den-zdarma"
      style={{ padding: '24px', background: PD.paperLt, borderTop: `1px solid ${PD.rule}` }}
      className="md:!pl-24 md:!pr-14 md:!py-8"
    >
      <h2 id="den-zdarma" style={{ fontFamily: PD_FONT_MONO, fontSize: 11, letterSpacing: 1.5, color: PD.inkMuted, margin: '0 0 10px', textTransform: 'uppercase', fontWeight: 400 }}>
        Den zdarma pro členy
      </h2>
      <p style={{ fontSize: 15, lineHeight: 1.6, color: PD.inkSoft, margin: '0 0 14px', maxWidth: 720 }}>
        Tenhle coworking je zapojený do členství COWORKINGS.cz. Členové tu mají den zdarma:
        až 3 dny měsíčně v zapojených coworcích, v jednom coworku jednou za čtvrtletí.
        Do 2. 2. 2027 má každý registrovaný coworker jeden den zdarma i bez placeného členství.
      </p>

      {(data.myHere ?? []).map((m) => (
        <div key={m.id} style={{ border: `1.5px solid ${PD.moss}`, background: PD.paperWhite, padding: '10px 14px', marginBottom: 12, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', maxWidth: 720 }}>
          <span style={{ fontSize: 14, color: PD.ink }}>
            Máte rezervováno na <strong>{weekday(m.date)} {dayLabel(m.date)}</strong>. Kód pro recepci:{' '}
            <strong style={{ fontFamily: PD_FONT_MONO, letterSpacing: 2 }}>{m.code}</strong>
          </span>
          <button type="button" onClick={() => cancel(m.id)} disabled={busy} style={{ fontSize: 13, color: PD.coral, background: 'none', border: 'none', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}>
            Zrušit
          </button>
        </div>
      ))}

      {booked && (
        <p role="status" style={{ fontFamily: PD_FONT_HAND, fontSize: 20, color: PD.moss, margin: '0 0 12px' }}>
          Hotovo! Kód {booked.code} vám přišel i e-mailem.
        </p>
      )}

      {globalBlock?.reason === 'not_logged_in' ? (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <Link href={loginHref} style={btnPrimary}>Den zdarma</Link>
          <span style={{ fontSize: 13, color: PD.inkMuted }}>Pro rezervaci se přihlaste.</span>
        </div>
      ) : globalBlock ? (
        <div style={{ border: `1.5px dashed ${PD.rule}`, background: PD.paperWhite, padding: '10px 14px', maxWidth: 720 }}>
          <span style={{ fontSize: 14, color: PD.inkSoft }}>{globalBlock.message} </span>
          <Link href="/ceniky" style={{ fontSize: 14, color: PD.accent, textDecoration: 'underline' }}>Jak funguje členství</Link>
        </div>
      ) : !open ? (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setOpen(true)} style={btnPrimary}>Den zdarma</button>
          {data.promo ? (
            <span style={{ fontSize: 13, color: PD.inkMuted }}>
              {data.promo.remaining > 0
                ? `Do ${dayLabel(data.promo.until)} máte jeden den zdarma i bez placeného členství.`
                : `Svůj jeden den zdarma do ${dayLabel(data.promo.until)} už máte rezervovaný nebo využitý.`}
            </span>
          ) : typeof data.remainingThisMonth === 'number' && (
            <span style={{ fontSize: 13, color: PD.inkMuted }}>
              Tento měsíc vám zbývá {data.remainingThisMonth} z 3 dnů zdarma.
            </span>
          )}
        </div>
      ) : (
        <div>
          {allBlocked && (
            <div role="status" style={{ border: `1.5px dashed ${PD.coral}`, background: PD.paperWhite, padding: '10px 14px', marginBottom: 12, maxWidth: 720, fontSize: 14, color: PD.inkSoft }}>
              V příštích {horizon} dnech tu teď den zdarma vzít nejde:
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {blockedReasons.map((m) => <li key={m}>{m}</li>)}
              </ul>
            </div>
          )}
          <div style={{ fontSize: 13, color: PD.inkMuted, marginBottom: 8 }}>
            Vyberte den (nejvýš {horizon} dní dopředu). Číslo ukazuje volná místa.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(76px, 1fr))', gap: 6, maxWidth: 820 }}>
            {days.map((d) => {
              const isSel = d.date === selected;
              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => { setSelected(d.date); setError(''); }}
                  aria-pressed={isSel}
                  aria-label={`${weekday(d.date)} ${dayLabel(d.date)}, ${d.ok ? `volno ${d.free}` : d.message}`}
                  style={{
                    padding: '6px 4px', textAlign: 'center', cursor: 'pointer',
                    border: `1.5px solid ${isSel ? PD.ink : PD.rule}`,
                    background: isSel ? (d.ok ? PD.moss : PD.ruleSoft) : d.ok ? PD.paperWhite : PD.paper,
                    color: isSel && d.ok ? PD.paperWhite : d.ok ? PD.ink : PD.inkMuted,
                    textDecoration: d.ok ? 'none' : 'line-through',
                  }}
                >
                  <div style={{ fontFamily: PD_FONT_MONO, fontSize: 10, letterSpacing: 1 }}>{weekday(d.date)}</div>
                  <div style={{ fontFamily: PD_FONT_DISPLAY, fontSize: 15, fontWeight: 500 }}>{+d.date.slice(8, 10)}. {+d.date.slice(5, 7)}.</div>
                  <div style={{ fontSize: 10 }}>{d.free > 0 ? `volno ${d.free}` : 'plno'}</div>
                </button>
              );
            })}
          </div>

          <div style={{ marginTop: 14, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            {sel && !sel.ok && (
              <span role="alert" style={{ fontSize: 14, color: PD.coral, maxWidth: 620 }}>
                {weekday(sel.date)} {dayLabel(sel.date)}: {sel.message}
              </span>
            )}
            {sel?.ok && (
              <button type="button" onClick={book} disabled={busy} style={{ ...btnPrimary, opacity: busy ? 0.6 : 1 }}>
                {busy ? 'Rezervuji…' : `Zarezervovat ${weekday(sel.date)} ${dayLabel(sel.date)}`}
              </button>
            )}
            <button type="button" onClick={() => { setOpen(false); setSelected(null); }} style={{ fontSize: 13, color: PD.inkMuted, background: 'none', border: 'none', textDecoration: 'underline', cursor: 'pointer' }}>
              Zavřít
            </button>
          </div>
        </div>
      )}

      {error && <p role="alert" style={{ fontSize: 14, color: PD.coral, margin: '12px 0 0' }}>{error}</p>}
    </section>
  );
}
