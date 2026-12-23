'use client';

// Map pin for an address (OpenStreetMap via Leaflet, same as MapView).
// Tap the map or drag the pin to move it; "Use my location" asks the browser for GPS
// and leaves the pin alone when that is not allowed or not available.

import { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import type * as Leaflet from 'leaflet';
import { LocateFixed } from 'lucide-react';
import { DIGOS_CENTER } from './shared';

export interface Pin { lat: number; lng: number }

const pinHtml = (icon: string) => `<div style="display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:999px;background:#e10600;color:#fff;font-size:16px;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)">${icon}</div>`;

type Props = {
  /** null = no pin placed yet; the map then opens on Digos. */
  value: Pin | null;
  onChange: (p: Pin) => void;
  className?: string;
  hint?: string;
  icon?: string;
};

export function PinPicker({ value, onChange, className = 'h-44', hint = 'Tap the map or drag the pin to your gate.', icon = '🏠' }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const marker = useRef<Leaflet.Marker | null>(null);
  const lib = useRef<typeof Leaflet | null>(null);
  const valueRef = useRef(value);
  const changeRef = useRef(onChange);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => { changeRef.current = onChange; }, [onChange]);

  /** Puts the pin at `p`, adding it the first time. */
  const showPin = (p: Pin) => {
    const lf = lib.current;
    if (!lf || !map.current) return;
    if (marker.current) {
      marker.current.setLatLng([p.lat, p.lng]);
      return;
    }
    const mk = lf.marker([p.lat, p.lng], { draggable: true, icon: lf.divIcon({ html: pinHtml(icon), className: '', iconSize: [34, 34], iconAnchor: [17, 17] }) }).addTo(map.current);
    mk.on('dragend', () => { const ll = mk.getLatLng(); changeRef.current({ lat: round(ll.lat), lng: round(ll.lng) }); });
    marker.current = mk;
  };

  useEffect(() => {
    let cancelled = false;
    import('leaflet').then((mod) => {
      if (cancelled || !el.current || map.current) return;
      const lf = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      const m = lf.map(el.current, { zoomControl: true, attributionControl: true });
      const start = valueRef.current;
      m.setView(start ? [start.lat, start.lng] : [DIGOS_CENTER.lat, DIGOS_CENTER.lng], start ? 15 : 13);
      lf.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
      m.on('click', (e: Leaflet.LeafletMouseEvent) => changeRef.current({ lat: round(e.latlng.lat), lng: round(e.latlng.lng) }));
      lib.current = lf;
      map.current = m;
      if (start) showPin(start);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the pin in sync when the value changes from outside (e.g. "Use my location").
  useEffect(() => {
    valueRef.current = value;
    if (!value || !map.current) return;
    const cur = marker.current?.getLatLng();
    if (cur && round(cur.lat) === value.lat && round(cur.lng) === value.lng) return;
    showPin(value);
    map.current.panTo([value.lat, value.lng]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value?.lat, value?.lng]);

  const useMyLocation = () => {
    setMsg('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setMsg('Location is not available on this device. Place the pin on the map instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onChange({ lat: round(pos.coords.latitude), lng: round(pos.coords.longitude) });
        setMsg('Pin set to your current location. Drag it if it is not exact.');
      },
      () => {
        setLocating(false);
        setMsg('We could not get your location. Place the pin on the map instead.');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  return (
    <div>
      <div ref={el} className={`w-full rounded-xl overflow-hidden border border-gray-200 z-0 ${className}`} />
      <div className="flex items-center justify-between gap-2 mt-1.5">
        <p className="text-xs text-gray-600">{hint}</p>
        <button type="button" onClick={useMyLocation} disabled={locating} className="shrink-0 h-11 md:h-8 px-3 rounded-full border border-gray-200 bg-white text-xs font-semibold text-primary hover:border-primary flex items-center gap-1 disabled:opacity-50">
          <LocateFixed className="w-3.5 h-3.5" /> {locating ? 'Locating…' : 'Use my location'}
        </button>
      </div>
      {msg && <p className="text-xs text-gray-600 mt-1" role="status">{msg}</p>}
    </div>
  );
}

function round(n: number) {
  return Math.round(n * 1e5) / 1e5;
}
