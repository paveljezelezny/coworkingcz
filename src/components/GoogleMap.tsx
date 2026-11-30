'use client';

import { useEffect, useRef, useState } from 'react';
import { setOptions, importLibrary } from '@googlemaps/js-api-loader';
import { type Currency, formatPrice } from '@/lib/country';

interface MarkerData {
  id: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  slug: string;
  prices?: {
    dayPass?:   { enabled: boolean; from: number | null };
    openSpace?: { enabled: boolean; from: number | null };
  };
  capacity?: number | null;
  isVerified?: boolean;
  photoUrl?: string;
  /** Měna cen v bublině; slovenské prostory mají eura. */
  currency?: Currency;
}

interface GoogleMapProps {
  markers: MarkerData[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

// City-centre fallback coordinates for Czech cities
const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  'Praha':             { lat: 50.0755, lng: 14.4378 },
  'Brno':              { lat: 49.1951, lng: 16.6068 },
  'Ostrava':           { lat: 49.8209, lng: 18.2625 },
  'Plzeň':             { lat: 49.7384, lng: 13.3736 },
  'Liberec':           { lat: 50.7663, lng: 15.0543 },
  'České Budějovice':  { lat: 48.9745, lng: 14.4743 },
  'Olomouc':           { lat: 49.5938, lng: 17.2509 },
  'Hradec Králové':    { lat: 50.2092, lng: 15.8328 },
  'Pardubice':         { lat: 50.0343, lng: 15.7812 },
  'Zlín':              { lat: 49.2235, lng: 17.6637 },
  'Karlovy Vary':      { lat: 50.2304, lng: 12.8710 },
  'Jihlava':           { lat: 49.3961, lng: 15.5875 },
};

export function getMarkerCoords(
  lat: number | null,
  lng: number | null,
  city: string
): { lat: number; lng: number } | null {
  if (lat && lng) return { lat, lng };
  return CITY_COORDS[city] ?? null;
}

export default function GoogleMap({ markers, selectedId, onSelect }: GoogleMapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<Map<string, google.maps.Marker>>(new Map());
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // Mapa se nenačte, dokud k tomu návštěvník nedá souhlas: Google při načtení
  // dostane jeho IP a ukládá si cookies. Lišta v public/cookie-banner.js vede
  // mapu pod kategorií "preferences" a po volbě pošle událost cc:consent.
  // Mapu nejde blokovat atributem data-cc, protože se nenačítá <script> tagem,
  // ale přes js-api-loader.
  const [hasConsent, setHasConsent] = useState(false);

  useEffect(() => {
    function read(): boolean {
      const api = (window as any).CookieConsent;
      const cat = api && typeof api.get === 'function' ? api.get() : null;
      return !!(cat && cat.preferences);
    }
    setHasConsent(read());
    function onConsent(e: Event) {
      const detail = (e as CustomEvent).detail as { preferences?: boolean } | undefined;
      setHasConsent(!!detail?.preferences);
    }
    window.addEventListener('cc:consent', onConsent);
    // Lišta se načítá s defer, takže v okamžiku prvního renderu ještě nemusí být.
    const t = setTimeout(() => setHasConsent(read()), 400);
    return () => {
      window.removeEventListener('cc:consent', onConsent);
      clearTimeout(t);
    };
  }, []);

  // Initialise map once consent is given
  useEffect(() => {
    if (!hasConsent || mapInstanceRef.current) return;
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      setLoadError('NEXT_PUBLIC_GOOGLE_MAPS_API_KEY není nastaven.');
      setIsLoading(false);
      return;
    }

    // v2 API: setOptions + importLibrary (Loader class was removed in v2)
    // APIOptions v2 používá klíče `key` a `v` - `apiKey`/`version` by se tiše
    // zahodily a mapa by se načetla bez API klíče (InvalidKey v produkci).
    setOptions({ key: apiKey, v: 'weekly' });

    importLibrary('maps').then(() => {
      if (!mapRef.current) return;

      const map = new google.maps.Map(mapRef.current, {
        center: { lat: 49.8175, lng: 15.473 }, // centre of Czechia
        zoom: 7,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
        styles: [
          { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
          { featureType: 'transit', stylers: [{ visibility: 'off' }] },
        ],
      });

      mapInstanceRef.current = map;
      infoWindowRef.current = new google.maps.InfoWindow();
      setIsLoading(false);
    }).catch((err: unknown) => {
      console.error('Google Maps load error:', err);
      setLoadError('Nepodařilo se načíst Google Maps. Zkontroluj API klíč.');
      setIsLoading(false);
    });
  }, [hasConsent]);

  // Sync markers whenever list changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || isLoading) return;

    const currentIds = new Set(markers.map((m) => m.id));

    // Remove stale markers
    markersRef.current.forEach((marker, id) => {
      if (!currentIds.has(id)) {
        marker.setMap(null);
        markersRef.current.delete(id);
      }
    });

    // Add / update markers
    markers.forEach((m) => {
      if (markersRef.current.has(m.id)) return; // already exists

      const marker = new google.maps.Marker({
        position: { lat: m.lat, lng: m.lng },
        map,
        title: m.name,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: '#2563eb',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2,
        },
        animation: google.maps.Animation.DROP,
      });

      marker.addListener('click', () => {
        onSelect(m.id);
        openInfoWindow(m, marker, map);
      });

      markersRef.current.set(m.id, marker);
    });
  }, [markers, isLoading]);

  // Highlight selected marker
  useEffect(() => {
    if (isLoading || !mapInstanceRef.current) return;
    markersRef.current.forEach((marker, id) => {
      marker.setIcon({
        path: google.maps.SymbolPath.CIRCLE,
        scale: id === selectedId ? 14 : 10,
        fillColor: id === selectedId ? '#f97316' : '#2563eb',
        fillOpacity: 1,
        strokeColor: '#ffffff',
        strokeWeight: 2,
      });
      if (id === selectedId) {
        mapInstanceRef.current?.panTo(marker.getPosition()!);
        const data = markers.find((m) => m.id === id);
        if (data) openInfoWindow(data, marker, mapInstanceRef.current!);
      }
    });
  }, [selectedId, markers, isLoading]);

  // URL fotky jde z editace vlastníka - pustíme jen http(s) a relativní cestu,
  // nikdy javascript:/data:. Nevalidní hodnota = fotka se prostě nevykreslí.
  // Po lomítku nesmí být ani další lomítko, ani zpětné lomítko: "//evil.cz/x.jpg"
  // i "/\evil.cz/x.jpg" prohlížeč normalizuje na cizí origin.
  function safePhotoUrl(url: string | undefined): string | null {
    if (typeof url !== 'string') return null;
    const u = url.trim();
    if (/^https?:\/\//i.test(u)) return u;
    if (/^\/[^/\\]/.test(u)) return u;
    return null;
  }

  function openInfoWindow(
    m: MarkerData,
    marker: google.maps.Marker,
    map: google.maps.Map
  ) {
    if (!infoWindowRef.current) return;

    // Obsah bubliny stavíme přes DOM a textContent, ne skládáním HTML stringu.
    // Název, adresa i fotka přicházejí z CoworkingEdit (vlastník coworkingu),
    // takže jako HTML by to bylo stored XSS na veřejné mapě.
    const root = document.createElement('div');
    root.style.cssText = 'font-family:system-ui,sans-serif;width:220px;padding:4px 0;';

    const photoSrc = safePhotoUrl(m.photoUrl);
    if (photoSrc) {
      const img = document.createElement('img');
      img.src = photoSrc;
      img.alt = m.name || 'coworking';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.style.cssText = 'width:100%;height:90px;object-fit:cover;border-radius:6px;margin-bottom:8px;';
      root.appendChild(img);
    }

    const titleEl = document.createElement('div');
    titleEl.style.cssText = 'font-weight:700;font-size:14px;margin-bottom:2px;';
    titleEl.textContent = m.name || 'coworking';
    if (m.isVerified) {
      const badge = document.createElement('span');
      badge.style.cssText = 'background:#2563eb;color:#fff;font-size:10px;padding:2px 6px;border-radius:999px;margin-left:4px;';
      badge.textContent = '✓ Ověřeno';
      titleEl.appendChild(badge);
    }
    root.appendChild(titleEl);

    const addressEl = document.createElement('div');
    addressEl.style.cssText = 'color:#6b7280;font-size:12px;margin-bottom:6px;';
    addressEl.textContent = `📍 ${[m.address, m.city].filter(Boolean).join(', ')}`;
    root.appendChild(addressEl);

    const priceRow = [
      m.prices?.dayPass?.enabled && m.prices.dayPass.from ? `od ${formatPrice(m.prices.dayPass.from, m.currency ?? 'CZK')}/den` : null,
      m.prices?.openSpace?.enabled && m.prices.openSpace.from ? `od ${formatPrice(m.prices.openSpace.from, m.currency ?? 'CZK')}/měs` : null,
    ].filter(Boolean).join(' \u00a0·\u00a0 ');
    if (priceRow) {
      const priceEl = document.createElement('div');
      priceEl.style.cssText = 'color:#374151;font-size:12px;margin-bottom:8px;';
      priceEl.textContent = priceRow;
      root.appendChild(priceEl);
    }

    const link = document.createElement('a');
    link.href = `/coworking/${encodeURIComponent(m.slug)}`;
    link.style.cssText = 'display:inline-block;background:#2563eb;color:#fff;padding:5px 12px;border-radius:6px;font-size:12px;font-weight:600;text-decoration:none;';
    link.textContent = 'Zobrazit detail →';
    root.appendChild(link);

    infoWindowRef.current.setContent(root);
    infoWindowRef.current.open(map, marker);
  }

  if (loadError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-red-50 text-red-600 text-sm p-8 text-center">
        <div>
          <p className="font-bold mb-1">Chyba načítání mapy</p>
          <p>{loadError}</p>
        </div>
      </div>
    );
  }

  if (!hasConsent) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gray-50 p-8 text-center">
        <div style={{ maxWidth: 420 }}>
          <p className="font-bold text-gray-900 mb-2">Mapa čeká na tvůj souhlas</p>
          <p className="text-sm text-gray-600 mb-5">
            Mapu dodává Google. Při načtení se mu odešle tvoje IP adresa a uloží se cookies,
            takže ji bez souhlasu nenačítáme. Souhlas můžeš kdykoli vzít zpět.
          </p>
          <button
            type="button"
            data-cc-open
            className="px-5 py-2.5 bg-gray-900 text-white rounded-lg text-sm font-semibold hover:bg-gray-800"
          >
            Nastavit souhlas a načíst mapu
          </button>
          <p className="text-xs text-gray-500 mt-4">
            Seznam coworkingů funguje i bez mapy, najdeš ho vedle i v katalogu.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-blue-50 z-10">
          <div className="text-center text-gray-500">
            <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm">Načítám mapu…</p>
          </div>
        </div>
      )}
      <div ref={mapRef} className="w-full h-full" />
    </div>
  );
}
