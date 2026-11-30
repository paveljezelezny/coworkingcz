'use client';

// Přehled dnů zdarma v /profil: zbývající nárok, rezervace s kódem a zrušení.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

interface Visit {
  id: string;
  date: string;
  code: string | null;
  status: string;
  statusLabel: string;
  coworkingSlug: string;
  coworkingName: string;
  canCancel: boolean;
}
interface Data {
  entitled: boolean;
  entitlementMessage: string | null;
  limits: { perMonth: number; perCoworkingQuarter: number; perCoworkingYear: number };
  remainingThisMonth: number;
  promo: { until: string; remaining: number } | null;
  remainingNextMonth: number;
  visits: Visit[];
}

const label = (d: string) => `${+d.slice(8, 10)}. ${+d.slice(5, 7)}. ${d.slice(0, 4)}`;
const STATUS_CLASS: Record<string, string> = {
  booked: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  checked_in: 'bg-blue-50 text-blue-700 border-blue-200',
  cancelled: 'bg-gray-50 text-gray-500 border-gray-200',
  no_show: 'bg-amber-50 text-amber-700 border-amber-200',
};

export function MyFreeDays() {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/free-days', { cache: 'no-store' });
      if (res.ok) setData(await res.json());
    } catch { /* sekce se prostě neukáže */ }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function cancel(id: string) {
    if (!confirm('Opravdu zrušit rezervaci dne zdarma? Den se vám pak do limitu nezapočítá.')) return;
    setBusy(id); setError('');
    try {
      const res = await fetch(`/api/free-days/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setError(json.error || 'Zrušení se nepovedlo.');
      await load();
    } finally {
      setBusy(null);
    }
  }

  if (!data) return null;
  const upcoming = data.visits.filter((v) => v.canCancel);
  const past = data.visits.filter((v) => !v.canCancel).slice(0, 10);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5" id="dny-zdarma">
      <h3 className="font-bold text-gray-900 mb-1">Dny zdarma</h3>
      {data.promo ? (
        <p className="text-sm text-gray-600 mb-3">
          Do {label(data.promo.until)} máte jeden den zdarma i bez placeného členství.{' '}
          {data.promo.remaining > 0 ? <strong>Zatím je volný.</strong> : <strong>Už ho máte rezervovaný nebo využitý.</strong>}{' '}
          S členstvím až {data.limits.perMonth} dny měsíčně. <Link href="/ceniky" className="text-blue-600 hover:underline">Členství</Link>
        </p>
      ) : data.entitled ? (
        <p className="text-sm text-gray-600 mb-3">
          Tento měsíc vám zbývá <strong>{data.remainingThisMonth} z {data.limits.perMonth}</strong>, příští měsíc {data.remainingNextMonth}.
          V jednom coworku jednou za čtvrtletí, nejvýš {data.limits.perCoworkingYear}x za rok.
        </p>
      ) : (
        <p className="text-sm text-gray-600 mb-3">
          {data.entitlementMessage} Až {data.limits.perMonth} dny zdarma měsíčně v zapojených coworcích.{' '}
          <Link href="/ceniky" className="text-blue-600 hover:underline">Členství</Link>
        </p>
      )}

      {upcoming.length > 0 && (
        <ul className="space-y-2 mb-3">
          {upcoming.map((v) => (
            <li key={v.id} className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-3">
              <div className="flex justify-between gap-2 items-start">
                <div className="min-w-0">
                  <Link href={`/coworking/${v.coworkingSlug}`} className="font-semibold text-sm text-gray-900 hover:underline block truncate">
                    {v.coworkingName}
                  </Link>
                  <div className="text-xs text-gray-600">{label(v.date)}</div>
                </div>
                <button
                  type="button"
                  onClick={() => cancel(v.id)}
                  disabled={busy === v.id}
                  className="text-xs text-red-600 hover:underline flex-shrink-0 disabled:opacity-50"
                >
                  Zrušit
                </button>
              </div>
              {v.code && (
                <div className="mt-2 text-xs text-gray-600">
                  Kód pro recepci: <span className="font-mono text-base font-bold tracking-widest text-gray-900">{v.code}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {past.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-gray-500 text-xs">Starší a zrušené ({past.length})</summary>
          <ul className="mt-2 space-y-1">
            {past.map((v) => (
              <li key={v.id} className="flex justify-between gap-2 text-xs">
                <span className="truncate">{label(v.date)} · {v.coworkingName}</span>
                <span className={`border rounded px-1.5 flex-shrink-0 ${STATUS_CLASS[v.status] ?? ''}`}>{v.statusLabel}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {upcoming.length === 0 && past.length === 0 && data.entitled && (
        <p className="text-xs text-gray-500">
          Den zdarma si vyberete na stránce coworkingu, který ho nabízí (sekce „Den zdarma pro členy").
        </p>
      )}
      {error && <p className="text-xs text-red-600 mt-2" role="alert">{error}</p>}
    </div>
  );
}
