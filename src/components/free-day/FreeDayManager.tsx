'use client';

// Správa dne zdarma v /spravce/[slug]: zapnutí, denní kapacita, rezervace po dnech,
// potvrzení příchodu podle kódu a označení „nedostavil se".

import { useCallback, useEffect, useState } from 'react';

interface Visit { id: string; date: string; status: string; statusLabel: string; code: string; memberName: string }
interface Data {
  today: string;
  setting: { enabled: boolean; dailyCapacity: number };
  maxDailyCapacity: number;
  lateCheckInDays: number;
  visits: Visit[];
}

const WEEKDAY = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];
const label = (d: string) => `${WEEKDAY[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${+d.slice(8, 10)}. ${+d.slice(5, 7)}. ${d.slice(0, 4)}`;
const STATUS_CLASS: Record<string, string> = {
  booked: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  checked_in: 'bg-blue-50 text-blue-700 border-blue-200',
  cancelled: 'bg-gray-50 text-gray-500 border-gray-200',
  no_show: 'bg-amber-50 text-amber-700 border-amber-200',
};

export function FreeDayManager({ slug }: { slug: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [capacity, setCapacity] = useState(1);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCancelled, setShowCancelled] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/free-days/manage?slug=${encodeURIComponent(slug)}`, { cache: 'no-store' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setLoadError(json.error || 'Nepodařilo se načíst.'); return null; }
    setData(json);
    return json as Data;
  }, [slug]);

  useEffect(() => {
    load().then((d) => {
      if (d) { setEnabled(d.setting.enabled); setCapacity(d.setting.dailyCapacity); }
    });
  }, [load]);

  async function saveSettings() {
    setSaving(true); setSaved('');
    try {
      const res = await fetch('/api/free-days/manage', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, enabled, dailyCapacity: capacity }),
      });
      const json = await res.json().catch(() => ({}));
      setSaved(res.ok ? 'Uloženo.' : json.error || 'Uložení se nepovedlo.');
      if (res.ok) await load();
    } finally {
      setSaving(false);
    }
  }

  async function action(body: Record<string, unknown>, okText: string) {
    setBusy(true); setMsg(null);
    try {
      const res = await fetch('/api/free-days/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, ...body }),
      });
      const json = await res.json().catch(() => ({}));
      setMsg(res.ok ? { ok: true, text: okText } : { ok: false, text: json.error || 'Nepovedlo se.' });
      if (res.ok) { setCode(''); await load(); }
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <p className="text-sm text-red-600">{loadError}</p>;
  if (!data) return <p className="text-sm text-gray-500">Načítám…</p>;

  const visible = data.visits.filter((v) => showCancelled || v.status !== 'cancelled');
  const byDay = new Map<string, Visit[]>();
  for (const v of visible) byDay.set(v.date, [...(byDay.get(v.date) ?? []), v]);
  const dirty = enabled !== data.setting.enabled || capacity !== data.setting.dailyCapacity;

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold text-gray-900 pb-3 border-b border-gray-100">Den zdarma pro členy</h2>

      <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 text-sm text-gray-700 space-y-1">
        <p>
          Členové COWORKINGS.cz si u vás můžou zarezervovat den zdarma. Pravidla hlídá systém: člen nejvýš
          3 dny zdarma měsíčně napříč všemi coworky, u vás nejvýš jednou za čtvrtletí a 3x za rok,
          a jen s platným členstvím. Do 2. 2. 2027 má každý registrovaný coworker jeden den zdarma
          i bez placeného členství. Rezervovat jde nejvýš 14 dní dopředu.
        </p>
        <p>Člen na recepci ukáže kód rezervace, vy ho zadáte níž a tím potvrdíte příchod.</p>
      </div>

      {/* Nastavení */}
      <div className="space-y-4">
        <label className="flex items-center gap-3 cursor-pointer">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="w-5 h-5" />
          <span className="text-sm font-semibold text-gray-900">Nabízet den zdarma členům</span>
        </label>
        <div>
          <label htmlFor="fd-capacity" className="block text-sm font-semibold text-gray-900 mb-1">Kolik dní zdarma za jeden den</label>
          <input
            id="fd-capacity"
            type="number"
            min={1}
            max={data.maxDailyCapacity}
            value={capacity}
            onChange={(e) => setCapacity(Math.max(1, Math.min(data.maxDailyCapacity, Math.floor(Number(e.target.value) || 1))))}
            className="input-field w-28"
          />
          <p className="text-xs text-gray-500 mt-1">Když je den plný, další člen ho nezarezervuje. Snížení kapacity už existující rezervace neruší.</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={saveSettings}
            disabled={saving || !dirty}
            className="px-4 py-2 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Ukládám…' : 'Uložit nastavení dne zdarma'}
          </button>
          {saved && <span className="text-sm text-gray-600" role="status">{saved}</span>}
        </div>
        {!data.setting.enabled && data.visits.some((v) => v.status === 'booked') && (
          <p className="text-xs text-amber-700">Den zdarma máte vypnutý, ale dřív založené rezervace platí dál.</p>
        )}
      </div>

      {/* Potvrzení příchodu */}
      <div className="border-t border-gray-100 pt-5">
        <h3 className="text-sm font-bold text-gray-900 mb-2">Potvrdit příchod</h3>
        <form
          onSubmit={(e) => { e.preventDefault(); if (code.trim()) action({ action: 'checkin', code }, 'Příchod potvrzený.'); }}
          className="flex gap-2 flex-wrap"
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Kód rezervace"
            aria-label="Kód rezervace"
            autoComplete="off"
            maxLength={14}
            className="input-field w-44 font-mono tracking-widest uppercase"
          />
          <button type="submit" disabled={busy || !code.trim()} className="px-4 py-2 bg-emerald-600 text-white text-sm font-semibold rounded-lg hover:bg-emerald-700 disabled:opacity-50">
            Potvrdit
          </button>
        </form>
        <p className="text-xs text-gray-500 mt-1">Potvrdit jde v den návštěvy, případně ještě {data.lateCheckInDays} dny po ní.</p>
        {msg && <p className={`text-sm mt-2 ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`} role="status">{msg.text}</p>}
      </div>

      {/* Rezervace po dnech */}
      <div className="border-t border-gray-100 pt-5">
        <div className="flex justify-between items-center mb-3 gap-2 flex-wrap">
          <h3 className="text-sm font-bold text-gray-900">Rezervace (14 dní zpět, 14 dopředu)</h3>
          <label className="text-xs text-gray-600 flex items-center gap-1.5">
            <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} /> zobrazit zrušené
          </label>
        </div>
        {byDay.size === 0 && <p className="text-sm text-gray-500">Zatím žádné rezervace.</p>}
        <div className="space-y-4">
          {Array.from(byDay.entries()).map(([day, list]) => {
            const active = list.filter((v) => v.status !== 'cancelled').length;
            return (
              <div key={day}>
                <div className={`text-xs font-semibold uppercase tracking-wide mb-1 ${day === data.today ? 'text-blue-700' : 'text-gray-500'}`}>
                  {label(day)}{day === data.today ? ' · dnes' : ''} · {active}/{data.setting.dailyCapacity}
                </div>
                <ul className="divide-y divide-gray-100 border border-gray-200 rounded-lg">
                  {list.map((v) => (
                    <li key={v.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm flex-wrap">
                      <span className="min-w-0 truncate">{v.memberName}</span>
                      <span className="flex items-center gap-2">
                        <span className="font-mono text-xs tracking-widest text-gray-600">{v.code}</span>
                        <span className={`text-xs border rounded px-1.5 ${STATUS_CLASS[v.status] ?? ''}`}>{v.statusLabel}</span>
                        {v.status === 'booked' && day <= data.today && (
                          <button type="button" disabled={busy} onClick={() => action({ action: 'checkin', code: v.code }, 'Příchod potvrzený.')} className="text-xs text-emerald-700 hover:underline">
                            Potvrdit příchod
                          </button>
                        )}
                        {v.status === 'booked' && day < data.today && (
                          <button type="button" disabled={busy} onClick={() => action({ action: 'no_show', id: v.id }, 'Označeno jako nedostavil se.')} className="text-xs text-amber-700 hover:underline">
                            Nedostavil se
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
