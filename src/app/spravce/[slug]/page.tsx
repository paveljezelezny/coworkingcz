'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, Save, ExternalLink, CheckCircle, AlertCircle,
  Info, Clock, Wifi, DollarSign, Image, Phone, Globe, Mail,
  MapPin, Users, Building2, Tag, DoorOpen, Plus, Trash2, X,
  AlertTriangle, Send, Loader2, CalendarCheck
} from 'lucide-react';
import { coworkingsData } from '@/lib/data/coworkings';
import { AMENITY_LABELS } from '@/lib/types';
import { FreeDayManager } from '@/components/free-day/FreeDayManager';

const DAYS = [
  { key: 'mon', label: 'Pondělí' },
  { key: 'tue', label: 'Úterý' },
  { key: 'wed', label: 'Středa' },
  { key: 'thu', label: 'Čtvrtek' },
  { key: 'fri', label: 'Pátek' },
  { key: 'sat', label: 'Sobota' },
  { key: 'sun', label: 'Neděle' },
];

const ALL_AMENITIES = Object.keys(AMENITY_LABELS);

type Tab = 'info' | 'contact' | 'hours' | 'amenities' | 'pricing' | 'photos' | 'rooms' | 'media' | 'deal' | 'freeday';

interface RoomData {
  id: string;
  name: string;
  type: 'meeting_room' | 'phone_booth' | 'private_office' | 'event_space';
  capacity: number | null;
  pricePerHour: number | null;
  description: string;
  photoUrl: string;
}

const ROOM_TYPES: { id: RoomData['type']; label: string }[] = [
  { id: 'meeting_room', label: 'Zasedací místnost' },
  { id: 'phone_booth', label: 'Telefonní budka' },
  { id: 'private_office', label: 'Soukromá kancelář' },
  { id: 'event_space', label: 'Eventový prostor' },
];

interface EditData {
  name?: string;
  shortDescription?: string;
  description?: string;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
  city?: string;
  zipCode?: string;
  openingHours?: Record<string, string>;
  amenities?: string[];
  prices?: {
    hourly?:    { enabled: boolean; from: number | null };
    dayPass?:   { enabled: boolean; from: number | null };
    openSpace?: { enabled: boolean; from: number | null };
    fixDesk?:   { enabled: boolean; from: number | null };
    office?:    { enabled: boolean; from: number | null };
  };
  capacity?: number | null;
  areaM2?: number | null;
  photos?: { url: string; caption?: string }[];
  rooms?: RoomData[];
  specialDeal?: {
    enabled: boolean;
    badgeText: string;
    description: string;
    validFrom: string | null;
    validTo: string | null;
  };
  youtubeUrl?: string;
  matterportUrl?: string;
  hasEventSpace?: boolean;
  venueTypes?: string[];
}

interface EditPageProps {
  params: { slug: string };
}

export default function EditCoworkingPage({ params }: EditPageProps) {
  const { data: session, status } = useSession();
  const router = useRouter();

  const baseCoworking = coworkingsData.find((c) => c.slug === params.slug);

  const [activeTab, setActiveTab] = useState<Tab>('info');
  const [formData, setFormData] = useState<EditData>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);

  // Slug change state
  const [slugInfo, setSlugInfo] = useState<{
    internalSlug: string;
    customSlug: string | null;
    effectiveSlug: string;
    canChange: boolean;
    daysUntilChange: number | null;
    rateLimitDays: number;
  } | null>(null);
  const [newSlugInput, setNewSlugInput] = useState('');
  const [slugChanging, setSlugChanging] = useState(false);
  const [slugError, setSlugError] = useState('');
  const [slugSuccess, setSlugSuccess] = useState('');

  // Transfer / "Vzdát se administrace" state
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferMode, setTransferMode] = useState<'transfer' | 'terminate' | null>(null);
  const [transferEmail, setTransferEmail] = useState('');
  const [transferMessage, setTransferMessage] = useState('');
  const [transferLoading, setTransferLoading] = useState(false);
  const [transferError, setTransferError] = useState('');
  const [pendingTransfer, setPendingTransfer] = useState<{
    id: string; toEmail: string; createdAt: string;
  } | null>(null);
  const [cancellingTransfer, setCancellingTransfer] = useState(false);

  // Merge static data with DB overrides
  const merged = {
    name: formData.name ?? baseCoworking?.name ?? '',
    shortDescription: formData.shortDescription ?? baseCoworking?.shortDescription ?? '',
    description: formData.description ?? baseCoworking?.description ?? '',
    phone: formData.phone ?? baseCoworking?.phone ?? '',
    email: formData.email ?? baseCoworking?.email ?? '',
    website: formData.website ?? baseCoworking?.website ?? '',
    address: formData.address ?? baseCoworking?.address ?? '',
    city: formData.city ?? baseCoworking?.city ?? '',
    zipCode: formData.zipCode ?? (baseCoworking as any)?.zipCode ?? '',
    openingHours: formData.openingHours ?? (baseCoworking?.openingHours as unknown as Record<string, string>) ?? {},
    amenities: formData.amenities ?? baseCoworking?.amenities ?? [],
    prices: formData.prices ?? (baseCoworking?.prices as any) ?? {
      hourly:    { enabled: false, from: null },
      dayPass:   { enabled: false, from: null },
      openSpace: { enabled: false, from: null },
      fixDesk:   { enabled: false, from: null },
      office:    { enabled: false, from: null },
    },
    capacity: formData.capacity ?? baseCoworking?.capacity ?? null,
    areaM2: formData.areaM2 ?? baseCoworking?.areaM2 ?? null,
    photos: formData.photos ?? (baseCoworking?.photos?.map((p) => ({ url: p.url, caption: p.caption })) ?? []),
    rooms: formData.rooms ?? [],
    youtubeUrl: formData.youtubeUrl ?? (baseCoworking as any)?.youtubeUrl ?? '',
    matterportUrl: formData.matterportUrl ?? (baseCoworking as any)?.matterportUrl ?? '',
    hasEventSpace: formData.hasEventSpace ?? (baseCoworking as any)?.hasEventSpace ?? false,
    venueTypes: formData.venueTypes ?? (baseCoworking as any)?.venueTypes ?? [],
    specialDeal: formData.specialDeal ?? (baseCoworking?.specialDeal as any) ?? {
      enabled: false,
      badgeText: '',
      description: '',
      validFrom: null,
      validTo: null,
    },
  };

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push(`/prihlaseni?callbackUrl=/spravce/${params.slug}`);
      return;
    }
    if (status === 'authenticated') {
      loadEditData();
      loadPendingTransfer();
      loadSlugInfo();
    }
  }, [status]);

  const loadEditData = async () => {
    try {
      const res = await fetch(`/api/coworkings/${params.slug}/edit`);
      if (res.status === 403 || res.status === 404) {
        setAccessDenied(true);
        return;
      }
      if (res.ok) {
        const { data } = await res.json();
        if (data && Object.keys(data).length > 0) {
          setFormData(data);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const loadPendingTransfer = async () => {
    try {
      const res = await fetch(`/api/coworkings/${params.slug}/transfer`);
      if (res.ok) {
        const data = await res.json();
        if (data.transfer) {
          setPendingTransfer(data.transfer);
        }
      }
    } catch {}
  };

  const loadSlugInfo = async () => {
    try {
      const res = await fetch(`/api/coworkings/${params.slug}/change-slug`);
      if (res.ok) {
        const data = await res.json();
        setSlugInfo(data);
        setNewSlugInput(data.effectiveSlug ?? '');
      }
    } catch {}
  };

  const handleSlugChange = async () => {
    if (!newSlugInput.trim()) return;
    setSlugChanging(true);
    setSlugError('');
    setSlugSuccess('');
    try {
      const res = await fetch(`/api/coworkings/${params.slug}/change-slug`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newSlug: newSlugInput.trim().toLowerCase() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSlugError(data.error || 'Chyba při změně slugu');
        return;
      }
      setSlugSuccess(`✓ URL změněna na /coworking/${data.newSlug}`);
      await loadSlugInfo();
    } catch {
      setSlugError('Chyba při komunikaci se serverem');
    } finally {
      setSlugChanging(false);
    }
  };

  const handleTransferSubmit = async () => {
    if (transferMode === 'transfer' && (!transferEmail || !transferEmail.includes('@'))) {
      setTransferError('Zadejte platný email');
      return;
    }

    setTransferLoading(true);
    setTransferError('');

    try {
      if (transferMode === 'terminate') {
        // "Terminate" = send email to us (info@coworkings.cz)
        // We just show confirmation - the user sees "napište nám na info@coworkings.cz"
        setShowTransferModal(false);
        setTransferMode(null);
        window.location.href = `mailto:info@coworkings.cz?subject=Ukončení správy coworkingu: ${params.slug}&body=${encodeURIComponent(transferMessage || `Chci ukončit správu coworkingu ${params.slug}.`)}`;
        return;
      }

      const res = await fetch(`/api/coworkings/${params.slug}/transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toEmail: transferEmail, message: transferMessage }),
      });

      const data = await res.json();

      if (!res.ok) {
        setTransferError(data.error || 'Chyba při odesílání žádosti');
        return;
      }

      setPendingTransfer(data.transfer);
      setShowTransferModal(false);
      setTransferMode(null);
      setTransferEmail('');
      setTransferMessage('');
    } catch {
      setTransferError('Chyba při odesílání žádosti');
    } finally {
      setTransferLoading(false);
    }
  };

  const handleCancelTransfer = async () => {
    if (!confirm('Opravdu chcete zrušit žádost o převod?')) return;

    setCancellingTransfer(true);
    try {
      const res = await fetch(`/api/coworkings/${params.slug}/transfer`, {
        method: 'DELETE',
      });

      if (res.ok) {
        setPendingTransfer(null);
      }
    } catch {} finally {
      setCancellingTransfer(false);
    }
  };

  const update = (field: keyof EditData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const updateHours = (day: string, value: string) => {
    // Základ musí být merged, ne prev.openingHours. Override se do veřejných dat
    // vkládá mělkým sloučením {...base, ...override}, takže kdyby se uložil jen
    // den, který správce zrovna přepsal, zbylých šest dní by z webu zmizelo.
    setFormData((prev) => ({
      ...prev,
      openingHours: {
        ...(prev.openingHours ?? (baseCoworking?.openingHours as unknown as Record<string, string>) ?? {}),
        [day]: value,
      },
    }));
  };

  const toggleAmenity = (amenity: string) => {
    const current = merged.amenities;
    const next = current.includes(amenity)
      ? current.filter((a) => a !== amenity)
      : [...current, amenity];
    update('amenities', next);
  };

  const updatePhoto = (idx: number, field: 'url' | 'caption', value: string) => {
    const photos = [...merged.photos];
    photos[idx] = { ...photos[idx], [field]: value };
    update('photos', photos);
  };

  const addPhoto = () => {
    update('photos', [...merged.photos, { url: '', caption: '' }]);
  };

  const removePhoto = (idx: number) => {
    update('photos', merged.photos.filter((_, i) => i !== idx));
  };

  // Room helpers
  const addRoom = () => {
    const newRoom: RoomData = {
      id: `room_${Date.now()}`,
      name: '',
      type: 'meeting_room',
      capacity: null,
      pricePerHour: null,
      description: '',
      photoUrl: '',
    };
    update('rooms', [...merged.rooms, newRoom]);
  };

  const updateRoom = (idx: number, field: keyof RoomData, value: unknown) => {
    const rooms = [...merged.rooms];
    rooms[idx] = { ...rooms[idx], [field]: value };
    update('rooms', rooms);
  };

  const removeRoom = (idx: number) => {
    update('rooms', merged.rooms.filter((_, i) => i !== idx));
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');

    try {
      const res = await fetch(`/api/coworkings/${params.slug}/edit`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Nepodařilo se uložit');
        return;
      }

      setSavedAt(new Date());
    } catch {
      setError('Chyba při ukládání');
    } finally {
      setSaving(false);
    }
  };

  if (status === 'loading' || loading) {
    return (
      <div className="flex items-center justify-center" style={{minHeight:320}}>
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div className="flex items-center justify-center p-4" style={{minHeight:320}}>
        <div className="bg-white rounded-2xl shadow-lg p-10 max-w-md w-full text-center">
          <AlertCircle className="w-14 h-14 text-red-400 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Přístup zamítnut</h2>
          <p className="text-gray-600 mb-6">
            Tento coworking nespravuješ. Nejdřív si ho{' '}
            <Link href={`/coworking/${params.slug}/narokovat`} className="text-blue-600 font-semibold">přivlastnit</Link>.
          </p>
          <Link href="/spravce" className="block w-full py-3 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition-colors">
            Zpět do správce
          </Link>
        </div>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'info', label: 'Základní info', icon: <Info className="w-4 h-4" /> },
    { id: 'contact', label: 'Kontakt', icon: <Phone className="w-4 h-4" /> },
    { id: 'hours', label: 'Otevírací doba', icon: <Clock className="w-4 h-4" /> },
    { id: 'amenities', label: 'Vybavení', icon: <Wifi className="w-4 h-4" /> },
    { id: 'pricing', label: 'Ceny', icon: <DollarSign className="w-4 h-4" /> },
    { id: 'photos', label: 'Fotografie', icon: <Image className="w-4 h-4" /> },
    { id: 'freeday', label: 'Den zdarma', icon: <CalendarCheck className="w-4 h-4" /> },
    // Taby Místnosti, Video & 3D a Special Deal jsou schované: ukládaly data,
    // která veřejný profil nikde nezobrazí, takže správce vyplňoval do prázdna.
    // Obsah tabů i ukládání v API zůstávají, až je detail začne zobrazovat,
    // stačí vrátit tyhle tři řádky:
    // { id: 'rooms', label: 'Místnosti', icon: <DoorOpen className="w-4 h-4" /> },
    // { id: 'media', label: 'Video & 3D', icon: <Globe className="w-4 h-4" /> },
    // { id: 'deal', label: 'Special Deal', icon: <Tag className="w-4 h-4" /> },
  ];

  return (
    <div>
      {/* Top bar - záměrně bez sticky: globální PDNav drží top:0 (z-50) a
          sub-taby layoutu top:70, takže druhá sticky lišta nahoře se pod ně
          schová i s tlačítkem Uložit. Uložit proto sedí ve spodní liště. */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/spravce" className="text-gray-500 hover:text-gray-700 flex-shrink-0">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div className="min-w-0">
              <h1 className="font-bold text-gray-900 truncate text-sm sm:text-base">{merged.name}</h1>
              <p className="text-xs text-gray-500">Editace profilu</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={`/coworking/${slugInfo?.effectiveSlug ?? params.slug}`}
              target="_blank"
              className="flex items-center gap-1.5 px-3 py-2 text-sm border border-gray-200 text-gray-600 rounded-lg hover:bg-gray-50 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span className="hidden sm:inline">Náhled</span>
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6">
        <div className="flex gap-6">
          {/* Sidebar tabs */}
          <div className="hidden sm:block w-48 flex-shrink-0">
            <nav className="space-y-1 sticky top-24">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-2.5 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                    activeTab === tab.id
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          {/* Mobile tabs */}
          <div className="sm:hidden w-full mb-4">
            <div className="flex gap-2 overflow-x-auto pb-2">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                    activeTab === tab.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-gray-200 text-gray-600'
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="bg-white rounded-xl border border-gray-200 p-6">

              {/* TAB: Den zdarma (vlastní ukládání přes /api/free-days/manage) */}
              {activeTab === 'freeday' && <FreeDayManager slug={params.slug} />}

              {/* TAB: Základní info */}
              {activeTab === 'info' && (
                <div className="space-y-5">
                  <h2 className="text-lg font-bold text-gray-900 pb-3 border-b border-gray-100">Základní informace</h2>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Název coworkingu *</label>
                    <input
                      type="text"
                      value={merged.name}
                      onChange={(e) => update('name', e.target.value)}
                      className="input-field w-full"
                      placeholder="Název coworkingu"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Krátký popis (zobrazuje se v kartičce)</label>
                    <input
                      type="text"
                      value={merged.shortDescription}
                      onChange={(e) => update('shortDescription', e.target.value)}
                      className="input-field w-full"
                      placeholder="Moderní coworkingový prostor v centru Prahy"
                      maxLength={120}
                    />
                    <p className="text-xs text-gray-400 mt-1">{merged.shortDescription?.length || 0}/120 znaků</p>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">Plný popis</label>
                    <textarea
                      value={merged.description}
                      onChange={(e) => update('description', e.target.value)}
                      rows={6}
                      className="input-field w-full resize-none"
                      placeholder="Popište svůj coworking podrobně - atmosféra, community, co nabízíte, proč k vám přijít..."
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-gray-900 mb-2">
                        <Users className="w-4 h-4 inline mr-1" />
                        Kapacita (počet míst)
                      </label>
                      <input
                        type="number"
                        value={merged.capacity ?? ''}
                        onChange={(e) => update('capacity', e.target.value ? Number(e.target.value) : null)}
                        className="input-field w-full"
                        placeholder="50"
                        min={1}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-gray-900 mb-2">
                        <Building2 className="w-4 h-4 inline mr-1" />
                        Plocha (m²)
                      </label>
                      <input
                        type="number"
                        value={merged.areaM2 ?? ''}
                        onChange={(e) => update('areaM2', e.target.value ? Number(e.target.value) : null)}
                        className="input-field w-full"
                        placeholder="400"
                        min={1}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: Kontakt */}
              {activeTab === 'contact' && (
                <div className="space-y-5">
                  <h2 className="text-lg font-bold text-gray-900 pb-3 border-b border-gray-100">Kontakt & adresa</h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-gray-900 mb-2">
                        <Phone className="w-4 h-4 inline mr-1" />
                        Telefon
                      </label>
                      <input
                        type="tel"
                        value={merged.phone}
                        onChange={(e) => update('phone', e.target.value)}
                        className="input-field w-full"
                        placeholder="+420 123 456 789"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-gray-900 mb-2">
                        <Mail className="w-4 h-4 inline mr-1" />
                        Email
                      </label>
                      <input
                        type="email"
                        value={merged.email}
                        onChange={(e) => update('email', e.target.value)}
                        className="input-field w-full"
                        placeholder="info@mujcoworking.cz"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-900 mb-2">
                      <Globe className="w-4 h-4 inline mr-1" />
                      Webová stránka
                    </label>
                    <input
                      type="url"
                      value={merged.website}
                      onChange={(e) => update('website', e.target.value)}
                      className="input-field w-full"
                      placeholder="https://www.mujcoworking.cz"
                    />
                  </div>

                  <div className="pt-2 border-t border-gray-100">
                    <h3 className="text-sm font-bold text-gray-900 mb-4 flex items-center gap-1">
                      <MapPin className="w-4 h-4" />
                      Adresa
                    </h3>
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-semibold text-gray-700 mb-2">Ulice a číslo</label>
                        <input
                          type="text"
                          value={merged.address}
                          onChange={(e) => update('address', e.target.value)}
                          className="input-field w-full"
                          placeholder="Václavské náměstí 1"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-semibold text-gray-700 mb-2">Město</label>
                          <input
                            type="text"
                            value={merged.city}
                            onChange={(e) => update('city', e.target.value)}
                            className="input-field w-full"
                            placeholder="Praha"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold text-gray-700 mb-2">PSČ</label>
                          <input
                            type="text"
                            value={merged.zipCode}
                            onChange={(e) => update('zipCode', e.target.value)}
                            className="input-field w-full"
                            placeholder="110 00"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: Otevírací doba */}
              {activeTab === 'hours' && (
                <div className="space-y-5">
                  <h2 className="text-lg font-bold text-gray-900 pb-3 border-b border-gray-100">Otevírací doba</h2>
                  <p className="text-sm text-gray-500">Formát: <code className="bg-gray-100 px-1 rounded">8:00 - 20:00</code> nebo <code className="bg-gray-100 px-1 rounded">Zavřeno</code></p>

                  <div className="space-y-3">
                    {DAYS.map(({ key, label }) => (
                      <div key={key} className="flex items-center gap-4">
                        <div className="w-24 text-sm font-semibold text-gray-700 flex-shrink-0">{label}</div>
                        <input
                          type="text"
                          value={merged.openingHours?.[key] ?? ''}
                          onChange={(e) => updateHours(key, e.target.value)}
                          className="input-field flex-1"
                          placeholder="8:00 - 20:00"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="pt-4 border-t border-gray-100">
                    <p className="text-xs text-gray-500 mb-2">Rychlé nastavení:</p>
                    <div className="flex gap-2 flex-wrap">
                      <button
                        onClick={() => {
                          const h: Record<string, string> = {};
                          DAYS.forEach(({ key }) => { h[key] = key === 'sat' || key === 'sun' ? 'Zavřeno' : '8:00 - 20:00'; });
                          update('openingHours', h);
                        }}
                        className="px-3 py-1.5 text-xs border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-600"
                      >
                        Po-Pá 8-20, víkend zavřeno
                      </button>
                      <button
                        onClick={() => {
                          const h: Record<string, string> = {};
                          DAYS.forEach(({ key }) => { h[key] = '0:00 - 24:00'; });
                          update('openingHours', h);
                        }}
                        className="px-3 py-1.5 text-xs border border-gray-200 rounded-lg hover:bg-gray-50 text-gray-600"
                      >
                        24/7
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: Vybavení */}
              {activeTab === 'amenities' && (
                <div className="space-y-5">
                  <h2 className="text-lg font-bold text-gray-900 pb-3 border-b border-gray-100">Vybavení a služby</h2>
                  <p className="text-sm text-gray-500">Zaškrtni vše, co váš coworking nabízí.</p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {ALL_AMENITIES.map((amenity) => {
                      const isSelected = merged.amenities.includes(amenity);
                      return (
                        <button
                          key={amenity}
                          onClick={() => toggleAmenity(amenity)}
                          className={`flex items-center gap-3 p-3 rounded-lg border-2 text-left transition-all ${
                            isSelected
                              ? 'border-blue-500 bg-blue-50 text-blue-800'
                              : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                          }`}
                        >
                          <div className={`w-5 h-5 rounded flex-shrink-0 flex items-center justify-center border-2 transition-colors ${
                            isSelected ? 'bg-blue-500 border-blue-500' : 'border-gray-300'
                          }`}>
                            {isSelected && (
                              <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </div>
                          <span className="text-sm font-medium">{AMENITY_LABELS[amenity] || amenity}</span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-xs text-gray-400">Vybráno: {merged.amenities.length} z {ALL_AMENITIES.length}</p>
                </div>
              )}

              {/* TAB: Ceny */}
              {activeTab === 'pricing' && (
                <div className="space-y-5">
                  <h2 className="text-lg font-bold text-gray-900 pb-3 border-b border-gray-100">Ceník</h2>
                  <p className="text-sm text-gray-500">Zaškrtni typy cen, které nabízíš, a zadej cenu "od" (bez DPH).</p>

                  <div className="space-y-3">
                    {([
                      { key: 'hourly',    label: 'Hodina',      unit: 'Kč/hod', color: 'blue' },
                      { key: 'dayPass',   label: 'Den',         unit: 'Kč/den', color: 'orange' },
                      { key: 'openSpace', label: 'Open Space',  unit: 'Kč/měs', color: 'green' },
                      { key: 'fixDesk',   label: 'Fix Desk',    unit: 'Kč/měs', color: 'purple' },
                      { key: 'office',    label: 'Kancelář',    unit: 'Kč/měs', color: 'teal' },
                    ] as const).map(({ key, label, unit, color }) => {
                      const entry = merged.prices?.[key] || { enabled: false, from: null };
                      const bgMap: Record<string, string> = {
                        blue: 'bg-blue-50 border-blue-100', orange: 'bg-orange-50 border-orange-100',
                        green: 'bg-green-50 border-green-100', purple: 'bg-purple-50 border-purple-100',
                        teal: 'bg-teal-50 border-teal-100',
                      };
                      const textMap: Record<string, string> = {
                        blue: 'text-blue-700', orange: 'text-orange-700', green: 'text-green-700',
                        purple: 'text-purple-700', teal: 'text-teal-700',
                      };
                      return (
                        <div key={key} className={`flex items-center gap-4 p-4 rounded-xl border ${bgMap[color]}`}>
                          <label className="flex items-center gap-2 w-36 flex-shrink-0 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={!!entry.enabled}
                              onChange={(e) => update('prices', {
                                ...merged.prices,
                                [key]: { ...entry, enabled: e.target.checked },
                              })}
                              className="w-4 h-4 rounded border-gray-300 focus:ring-2 focus:ring-blue-500"
                            />
                            <span className={`text-sm font-bold ${textMap[color]}`}>{label}</span>
                          </label>
                          <div className="flex items-center gap-2 flex-1">
                            <span className="text-xs text-gray-500 whitespace-nowrap">od</span>
                            <input
                              type="number"
                              min={0}
                              placeholder="-"
                              disabled={!entry.enabled}
                              value={entry.from ?? ''}
                              onChange={(e) => update('prices', {
                                ...merged.prices,
                                [key]: { ...entry, from: e.target.value ? Number(e.target.value) : null },
                              })}
                              className="w-28 px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-white/60 disabled:text-gray-400 bg-white"
                            />
                            <span className="text-xs text-gray-500">{unit}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB: Fotografie */}
              {activeTab === 'photos' && (
                <div className="space-y-5">
                  <h2 className="text-lg font-bold text-gray-900 pb-3 border-b border-gray-100">Fotografie</h2>
                  <p className="text-sm text-gray-500">Zadej URL adresy fotek (z vlastního webu, Google Drive, Cloudinary apod.). Max. 6 fotek.</p>

                  <div className="space-y-4">
                    {merged.photos.map((photo, idx) => (
                      <div key={idx} className="border border-gray-200 rounded-xl p-4">
                        <div className="flex items-start gap-3">
                          {photo.url && (
                            <img
                              src={photo.url}
                              alt={photo.caption || `Foto ${idx + 1}`}
                              className="w-20 h-16 object-cover rounded-lg flex-shrink-0 bg-gray-100"
                              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                            />
                          )}
                          {!photo.url && (
                            <div className="w-20 h-16 bg-gray-100 rounded-lg flex items-center justify-center flex-shrink-0 text-gray-300">
                              <Image className="w-6 h-6" />
                            </div>
                          )}
                          <div className="flex-1 space-y-2">
                            <input
                              type="url"
                              value={photo.url}
                              onChange={(e) => updatePhoto(idx, 'url', e.target.value)}
                              className="input-field w-full text-sm"
                              placeholder="https://..."
                            />
                            <input
                              type="text"
                              value={photo.caption || ''}
                              onChange={(e) => updatePhoto(idx, 'caption', e.target.value)}
                              className="input-field w-full text-sm"
                              placeholder="Popisek fotky (volitelné)"
                            />
                          </div>
                          <button
                            onClick={() => removePhoto(idx)}
                            className="text-red-400 hover:text-red-600 transition-colors flex-shrink-0 mt-1"
                            title="Odebrat fotku"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {merged.photos.length < 6 && (
                    <button
                      onClick={addPhoto}
                      className="w-full py-3 border-2 border-dashed border-gray-300 rounded-xl text-gray-500 hover:border-blue-400 hover:text-blue-600 transition-colors text-sm font-medium"
                    >
                      + Přidat fotku
                    </button>
                  )}
                </div>
              )}

            {/* TAB: Místnosti / Zasedací místnosti */}
            {activeTab === 'rooms' && (
              <div className="space-y-6">
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl text-sm text-blue-800">
                  <strong>Zasedací místnosti a prostory</strong> - přidejte místnosti, které mohou vaši členové a návštěvníci rezervovat.
                  {merged.rooms.length > 0 && (
                    <span className="block mt-1 text-blue-600">{merged.rooms.length} {merged.rooms.length === 1 ? 'místnost' : merged.rooms.length < 5 ? 'místnosti' : 'místností'}</span>
                  )}
                </div>

                {/* Room list */}
                {merged.rooms.map((room, idx) => (
                  <div key={room.id} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                    {/* Room header */}
                    <div className="flex items-center justify-between px-5 py-3 bg-gray-50 border-b border-gray-200">
                      <div className="flex items-center gap-3">
                        <DoorOpen className="w-4 h-4 text-blue-600" />
                        <span className="text-sm font-semibold text-gray-900">
                          {room.name || `Místnost ${idx + 1}`}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                          {ROOM_TYPES.find(t => t.id === room.type)?.label ?? room.type}
                        </span>
                      </div>
                      <button
                        onClick={() => removeRoom(idx)}
                        className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                        title="Odstranit místnost"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Room form */}
                    <div className="p-5 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* Name */}
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Název *</label>
                          <input
                            type="text"
                            value={room.name}
                            onChange={e => updateRoom(idx, 'name', e.target.value)}
                            placeholder="např. Zasedačka A1"
                            className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                          />
                        </div>

                        {/* Type */}
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Typ</label>
                          <select
                            value={room.type}
                            onChange={e => updateRoom(idx, 'type', e.target.value)}
                            className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                          >
                            {ROOM_TYPES.map(t => (
                              <option key={t.id} value={t.id}>{t.label}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                        {/* Capacity */}
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Kapacita (osob)</label>
                          <input
                            type="number"
                            min="1"
                            max="500"
                            value={room.capacity ?? ''}
                            onChange={e => updateRoom(idx, 'capacity', e.target.value ? parseInt(e.target.value) : null)}
                            placeholder="8"
                            className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                          />
                        </div>

                        {/* Price per hour */}
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">Cena/hod (Kč)</label>
                          <input
                            type="number"
                            min="0"
                            step="50"
                            value={room.pricePerHour ?? ''}
                            onChange={e => updateRoom(idx, 'pricePerHour', e.target.value ? parseInt(e.target.value) : null)}
                            placeholder="300"
                            className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                          />
                        </div>

                        {/* Photo URL */}
                        <div className="col-span-2 sm:col-span-1">
                          <label className="block text-sm font-medium text-gray-700 mb-1">Foto URL</label>
                          <input
                            type="url"
                            value={room.photoUrl}
                            onChange={e => updateRoom(idx, 'photoUrl', e.target.value)}
                            placeholder="https://..."
                            className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                          />
                        </div>
                      </div>

                      {/* Description */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Popis</label>
                        <textarea
                          rows={2}
                          value={room.description}
                          onChange={e => updateRoom(idx, 'description', e.target.value)}
                          placeholder="Klimatizovaná místnost s TV a whiteboardem..."
                          className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none"
                        />
                      </div>
                    </div>
                  </div>
                ))}

                {/* Add room button */}
                <button
                  onClick={addRoom}
                  className="w-full py-3 border-2 border-dashed border-gray-300 rounded-xl text-sm font-medium text-gray-500 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50 transition-all flex items-center justify-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Přidat místnost
                </button>

                {merged.rooms.length === 0 && (
                  <div className="text-center py-8 text-gray-400">
                    <DoorOpen className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                    <p className="text-sm">Zatím žádné místnosti. Klikněte na tlačítko výše pro přidání.</p>
                  </div>
                )}
              </div>
            )}

            {/* TAB: Video & 3D tour & Event space */}
            {activeTab === 'media' && (
              <div className="space-y-8">
                <div>
                  <h3 className="text-base font-bold text-gray-900 mb-1 flex items-center gap-2">
                    <span className="text-red-500">▶</span> YouTube video prohlídka
                  </h3>
                  <p className="text-sm text-gray-500 mb-3">
                    Vlož URL YouTube videa (formát youtube.com/watch?v=... nebo youtu.be/...). Video se zobrazí na profilu coworkingu.
                  </p>
                  <input
                    type="url"
                    value={merged.youtubeUrl}
                    onChange={(e) => update('youtubeUrl', e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <h3 className="text-base font-bold text-gray-900 mb-1 flex items-center gap-2">
                    <span className="text-purple-500">📦</span> 3D virtuální prohlídka
                  </h3>
                  <p className="text-sm text-gray-500 mb-3">
                    Vlož embed URL 3D prohlídky (Matterport, Kuula, nebo jiná platforma). URL musí být přímo embed odkaz (iframe src).
                  </p>
                  <input
                    type="url"
                    value={merged.matterportUrl}
                    onChange={(e) => update('matterportUrl', e.target.value)}
                    placeholder="https://my.matterport.com/show/?m=..."
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <h3 className="text-base font-bold text-gray-900 mb-1 flex items-center gap-2">
                    <span className="text-purple-600">🎪</span> Eventový prostor k pronájmu
                  </h3>
                  <p className="text-sm text-gray-500 mb-3">
                    Pokud nabízíte prostory k pronájmu pro akce třetích stran, zapněte tuto možnost. Na profilu se zobrazí odkaz na Prostorna.cz.
                  </p>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <div
                      onClick={() => update('hasEventSpace', !merged.hasEventSpace)}
                      className={`relative w-12 h-6 rounded-full transition-colors ${merged.hasEventSpace ? 'bg-blue-600' : 'bg-gray-300'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${merged.hasEventSpace ? 'translate-x-6' : ''}`} />
                    </div>
                    <span className="text-sm font-medium text-gray-900">
                      {merged.hasEventSpace ? 'Ano, nabízím eventový prostor' : 'Ne, eventový prostor nenabízím'}
                    </span>
                  </label>
                </div>

                <div>
                  <h3 className="text-base font-bold text-gray-900 mb-1">Typy prostoru</h3>
                  <p className="text-sm text-gray-500 mb-3">
                    Zaškrtněte, pro jaké typy aktivit a akcí se váš prostor hodí.
                  </p>
                  {[
                    { id: 'coworking', label: '💼 Coworking' },
                    { id: 'event', label: '🎉 Eventy a konference' },
                    { id: 'workshop', label: '🛠️ Workshopy' },
                    { id: 'meeting', label: '🤝 Schůzky a meetingy' },
                    { id: 'photography', label: '📷 Fotografování' },
                    { id: 'filming', label: '🎬 Filmování' },
                    { id: 'yoga', label: '🧘 Yoga a sportovní aktivity' },
                    { id: 'exhibition', label: '🖼️ Výstavy' },
                  ].map((vt) => {
                    const checked = merged.venueTypes.includes(vt.id);
                    return (
                      <label key={vt.id} className="flex items-center gap-3 py-2 cursor-pointer hover:bg-gray-50 rounded-lg px-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const current = merged.venueTypes;
                            update('venueTypes', checked ? current.filter((v: string) => v !== vt.id) : [...current, vt.id]);
                          }}
                          className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span className="text-sm text-gray-900">{vt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB: Special Deal */}
            {activeTab === 'deal' && (
              <div className="space-y-6">
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-800">
                  <strong>Special Deal</strong> je zvýhodněná nabídka, kterou můžete zobrazit návštěvníkům vašeho profilu. Dostupné při ročním předplatném.
                </div>

                {/* Enabled toggle */}
                <div className="flex items-center justify-between p-4 bg-white border border-gray-200 rounded-xl">
                  <div>
                    <div className="font-semibold text-gray-900">Aktivovat Special Deal</div>
                    <div className="text-sm text-gray-500">Zobrazí štítek na kartě a banneru v detailu</div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={(merged.specialDeal as any)?.enabled ?? false}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          specialDeal: {
                            ...((prev.specialDeal as any) ?? {}),
                            enabled: e.target.checked,
                            badgeText: (prev.specialDeal as any)?.badgeText ?? '',
                            description: (prev.specialDeal as any)?.description ?? '',
                            validFrom: (prev.specialDeal as any)?.validFrom ?? null,
                            validTo: (prev.specialDeal as any)?.validTo ?? null,
                          },
                        }))
                      }
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>

                {/* Badge text */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Text štítku <span className="text-gray-400 font-normal">(max 30 znaků, zobrazí se na kartě)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={(merged.specialDeal as any)?.badgeText ?? ''}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        specialDeal: {
                          ...((prev.specialDeal as any) ?? {}),
                          enabled: (prev.specialDeal as any)?.enabled ?? false,
                          badgeText: e.target.value,
                          description: (prev.specialDeal as any)?.description ?? '',
                          validFrom: (prev.specialDeal as any)?.validFrom ?? null,
                          validTo: (prev.specialDeal as any)?.validTo ?? null,
                        },
                      }))
                    }
                    placeholder="např. 1 den zdarma"
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                  />
                  <div className="text-xs text-gray-400 mt-1 text-right">
                    {((merged.specialDeal as any)?.badgeText ?? '').length}/30
                  </div>
                </div>

                {/* Description */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Podrobný popis <span className="text-gray-400 font-normal">(zobrazí se v detailu profilu)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={(merged.specialDeal as any)?.description ?? ''}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        specialDeal: {
                          ...((prev.specialDeal as any) ?? {}),
                          enabled: (prev.specialDeal as any)?.enabled ?? false,
                          badgeText: (prev.specialDeal as any)?.badgeText ?? '',
                          description: e.target.value,
                          validFrom: (prev.specialDeal as any)?.validFrom ?? null,
                          validTo: (prev.specialDeal as any)?.validTo ?? null,
                        },
                      }))
                    }
                    placeholder="Popište svou nabídku podrobněji..."
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
                  />
                </div>

                {/* Date range */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Platí od</label>
                    <input
                      type="date"
                      value={(merged.specialDeal as any)?.validFrom ?? ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          specialDeal: {
                            ...((prev.specialDeal as any) ?? {}),
                            enabled: (prev.specialDeal as any)?.enabled ?? false,
                            badgeText: (prev.specialDeal as any)?.badgeText ?? '',
                            description: (prev.specialDeal as any)?.description ?? '',
                            validFrom: e.target.value || null,
                            validTo: (prev.specialDeal as any)?.validTo ?? null,
                          },
                        }))
                      }
                      className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Platí do</label>
                    <input
                      type="date"
                      value={(merged.specialDeal as any)?.validTo ?? ''}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          specialDeal: {
                            ...((prev.specialDeal as any) ?? {}),
                            enabled: (prev.specialDeal as any)?.enabled ?? false,
                            badgeText: (prev.specialDeal as any)?.badgeText ?? '',
                            description: (prev.specialDeal as any)?.description ?? '',
                            validFrom: (prev.specialDeal as any)?.validFrom ?? null,
                            validTo: e.target.value || null,
                          },
                        }))
                      }
                      className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>
                </div>
              </div>
            )}

            </div>
          </div>
        </div>

        {/* ===== Změna URL slugu ===== */}
        <div className="mt-10 border-t border-gray-200 pt-8">
          <h3 className="text-lg font-bold text-gray-900 mb-1 flex items-center gap-2">
            <Globe className="w-5 h-5 text-blue-500" />
            URL adresa coworkingu
          </h3>
          <p className="text-sm text-gray-500 mb-5">
            Veřejná adresa vašeho profilu na coworkings.cz. Lze měnit max. 1× za 30 dní.
          </p>

          {slugInfo ? (
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-5 space-y-4">
              {/* Current URL display */}
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Aktuální URL</p>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-400">coworkings.cz/coworking/</span>
                  <span className="font-mono font-semibold text-blue-700">{slugInfo.effectiveSlug}</span>
                  {slugInfo.customSlug && (
                    <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">vlastní</span>
                  )}
                  {!slugInfo.customSlug && (
                    <span className="text-xs bg-gray-200 text-gray-600 px-2 py-0.5 rounded-full">výchozí</span>
                  )}
                </div>
              </div>

              {/* Rate limit warning */}
              {!slugInfo.canChange && (
                <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  <Clock className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-amber-800">
                    Slug lze změnit za <strong>{slugInfo.daysUntilChange} dní</strong>. Funkce je omezena na 1 změnu za {slugInfo.rateLimitDays} dní.
                  </p>
                </div>
              )}

              {/* Change form */}
              {slugInfo.canChange && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                      Nový slug (část URL za /coworking/)
                    </label>
                    <div className="flex gap-2">
                      <div className="flex-1 relative">
                        <input
                          type="text"
                          value={newSlugInput}
                          onChange={(e) => {
                            setNewSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                            setSlugError('');
                            setSlugSuccess('');
                          }}
                          placeholder="nazev-coworkingu"
                          maxLength={80}
                          className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-400"
                        />
                      </div>
                      <button
                        onClick={handleSlugChange}
                        disabled={slugChanging || !newSlugInput || newSlugInput === slugInfo.effectiveSlug}
                        className="px-4 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center gap-2"
                      >
                        {slugChanging ? (
                          <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        Uložit
                      </button>
                    </div>
                    <p className="mt-1.5 text-xs text-gray-400">
                      Pouze malá písmena a-z, číslice 0-9 a pomlčky. Bez mezer a háčků.
                    </p>
                  </div>

                  {/* Preview */}
                  {newSlugInput && newSlugInput !== slugInfo.effectiveSlug && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                      <p className="text-xs text-blue-700">
                        Nová URL: <span className="font-mono font-semibold">coworkings.cz/coworking/{newSlugInput}</span>
                      </p>
                      {slugInfo.effectiveSlug && (
                        <p className="text-xs text-blue-500 mt-0.5">
                          Stará URL bude automaticky přesměrována.
                        </p>
                      )}
                    </div>
                  )}

                  {/* SEO warning */}
                  <div className="flex items-start gap-2 text-xs text-gray-500">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0 mt-0.5" />
                    <span>Změna URL může dočasně ovlivnit SEO pozici. Přesměrování je automatické.</span>
                  </div>
                </div>
              )}

              {/* Feedback messages */}
              {slugError && (
                <p className="text-sm text-red-600 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4" /> {slugError}
                </p>
              )}
              {slugSuccess && (
                <p className="text-sm text-green-600 flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4" /> {slugSuccess}
                </p>
              )}
            </div>
          ) : (
            <div className="text-sm text-gray-400 italic">Načítání informací o slugu...</div>
          )}
        </div>

        {/* ===== Vzdát se administrace ===== */}
        <div className="mt-12 border-t border-red-200 pt-8">
          <h3 className="text-lg font-bold text-red-800 mb-2 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5" />
            Vzdát se administrace
          </h3>
          <p className="text-sm text-gray-600 mb-4">
            Pokud již nechcete tento coworking spravovat, můžete správu převést na někoho jiného
            nebo ukončit administraci úplně. Data coworkingu a členů v COW.OS zůstanou zachována.
          </p>

          {pendingTransfer ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <Loader2 className="w-5 h-5 text-amber-600 animate-spin" />
                  <div>
                    <p className="font-semibold text-amber-800">Čeká se na převzetí...</p>
                    <p className="text-sm text-amber-700">
                      Výzva odeslána na <span className="font-semibold">{pendingTransfer.toEmail}</span>
                      {' · '}
                      {new Date(pendingTransfer.createdAt).toLocaleDateString('cs-CZ')}
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleCancelTransfer}
                  disabled={cancellingTransfer}
                  className="px-4 py-2 text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors disabled:opacity-60"
                >
                  {cancellingTransfer ? 'Ruším...' : 'Zrušit žádost'}
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setShowTransferModal(true)}
              className="px-5 py-2.5 text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors"
            >
              Vzdát se administrace
            </button>
          )}
        </div>
      </div>

      {/* Spodní lišta s uložením - drží se u dolního okraje okna, takže Uložit
          je dosažitelné i uprostřed dlouhého formuláře. Nahoře to nejde:
          PDNav (top:0, z-50) a sub-taby layoutu (top:70) tam už sedí.
          Na záložce Den zdarma se schová: ta má vlastní ukládání. */}
      <div className={`sticky bottom-0 z-30 bg-white border-t border-gray-200 ${activeTab === 'freeday' ? 'hidden' : ''}`}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-end gap-3">
          {savedAt && !error && (
            <span className="text-xs text-green-600 flex items-center gap-1">
              <CheckCircle className="w-3.5 h-3.5" />
              Uloženo {savedAt.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          {error && (
            <span className="text-xs text-red-600 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" />
              {error}
            </span>
          )}
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1.5 px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60"
          >
            {saving ? (
              <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            {saving ? 'Ukládám...' : 'Uložit změny'}
          </button>
        </div>
      </div>

      {/* ===== Transfer Modal ===== */}
      {showTransferModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-gray-900">Vzdát se administrace</h3>
              <button
                onClick={() => { setShowTransferModal(false); setTransferMode(null); setTransferError(''); }}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!transferMode ? (
              <div className="space-y-3">
                <p className="text-sm text-gray-600 mb-4">
                  Co chcete s administrací tohoto coworkingu udělat?
                </p>
                <button
                  onClick={() => setTransferMode('transfer')}
                  className="w-full p-4 text-left border border-gray-200 rounded-xl hover:border-blue-300 hover:bg-blue-50 transition-colors"
                >
                  <p className="font-semibold text-gray-900">Převést na někoho jiného</p>
                  <p className="text-sm text-gray-500 mt-1">
                    Zadáte email nového správce, který dostane výzvu k převzetí.
                  </p>
                </button>
                <button
                  onClick={() => setTransferMode('terminate')}
                  className="w-full p-4 text-left border border-gray-200 rounded-xl hover:border-red-300 hover:bg-red-50 transition-colors"
                >
                  <p className="font-semibold text-gray-900">Ukončit administraci úplně</p>
                  <p className="text-sm text-gray-500 mt-1">
                    Napíšete nám email, že chcete ukončit správu. Data zůstanou zachována.
                  </p>
                </button>
              </div>
            ) : transferMode === 'transfer' ? (
              <div className="space-y-4">
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                  <p className="text-sm text-amber-800">
                    <strong>Pozor:</strong> Po převzetí novým správcem ztratíte přístup k editaci tohoto coworkingu
                    a jeho COW.OS.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Email nového správce *
                  </label>
                  <input
                    type="email"
                    value={transferEmail}
                    onChange={(e) => setTransferEmail(e.target.value)}
                    placeholder="novyspravce@email.cz"
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Zpráva (volitelné)
                  </label>
                  <textarea
                    value={transferMessage}
                    onChange={(e) => setTransferMessage(e.target.value)}
                    placeholder="Zpráva pro nového správce..."
                    rows={3}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none"
                  />
                </div>
                {transferError && (
                  <p className="text-sm text-red-600 flex items-center gap-1">
                    <AlertCircle className="w-4 h-4" /> {transferError}
                  </p>
                )}
                <div className="flex gap-3">
                  <button
                    onClick={() => { setTransferMode(null); setTransferError(''); }}
                    className="flex-1 py-3 text-sm font-semibold text-gray-700 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors"
                  >
                    Zpět
                  </button>
                  <button
                    onClick={handleTransferSubmit}
                    disabled={transferLoading || !transferEmail}
                    className="flex-1 py-3 text-sm font-semibold text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {transferLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    Odeslat výzvu
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                  <p className="text-sm text-red-800">
                    <strong>Ukončení administrace</strong> - napíšete nám email na info@coworkings.cz
                    s žádostí o ukončení správy. Data coworkingu a členů zůstanou v systému.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Důvod / zpráva (volitelné)
                  </label>
                  <textarea
                    value={transferMessage}
                    onChange={(e) => setTransferMessage(e.target.value)}
                    placeholder="Chci ukončit správu coworkingu, protože..."
                    rows={3}
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none"
                  />
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => { setTransferMode(null); setTransferError(''); }}
                    className="flex-1 py-3 text-sm font-semibold text-gray-700 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors"
                  >
                    Zpět
                  </button>
                  <button
                    onClick={handleTransferSubmit}
                    className="flex-1 py-3 text-sm font-semibold text-white bg-red-600 rounded-xl hover:bg-red-700 transition-colors flex items-center justify-center gap-2"
                  >
                    <Mail className="w-4 h-4" />
                    Napsat email
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
