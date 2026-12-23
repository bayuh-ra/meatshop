'use client';

// Delivery address for a staff order: a saved address or a typed one, with its pin dropped on the map.

import { MapView, type MapMarker } from '@/components/map-view';
import type { OrderCustomer } from '@/types/customer';
import type { AddressDraft, OrderBranch } from './types';

/** Digos City, used only when neither the branch nor the address has a pin yet. */
const FALLBACK_CENTER: [number, number] = [6.7497, 125.3572];
const fieldCls = 'w-full h-11 rounded-lg border border-[#eadfd6] bg-white px-3 text-sm text-brand-ink outline-none focus:border-brand-ink';

type Props = {
  branch: OrderBranch;
  customer?: OrderCustomer;
  value: AddressDraft;
  onChange: (value: AddressDraft) => void;
};

export function DeliveryAddress({ branch, customer, value, onChange }: Props) {
  const branchPin = branch.lat !== null && branch.lng !== null ? { lat: branch.lat, lng: branch.lng } : undefined;
  const markers: MapMarker[] = [];
  if (branchPin) markers.push({ id: 'branch', ...branchPin, label: '🏪', color: '#1a1a1a' });
  if (value.pin) markers.push({ id: 'pin', ...value.pin, label: '📍', z: 1000 });
  const start = value.pin ?? branchPin;

  return (
    <div className="space-y-2">
      {!!customer?.addresses.length && (
        <select aria-label="Saved address" className={fieldCls} value=""
          onChange={(e) => {
            const a = customer.addresses.find((x) => x.id === e.target.value);
            if (a) onChange({ line: a.line, pin: { lat: a.lat, lng: a.lng } });
          }}>
          <option value="" disabled>Use a saved address…</option>
          {customer.addresses.map((a) => <option key={a.id} value={a.id}>{a.label ? `${a.label} · ` : ''}{a.line}</option>)}
        </select>
      )}
      <input aria-label="Delivery address" className={fieldCls} value={value.line} placeholder="House no., street, barangay, landmark"
        onChange={(e) => onChange({ ...value, line: e.target.value })} />
      <p className="text-xs text-[#5c5250]">Click the map to drop the pin on the house.</p>
      {/* Keyed so the map re-centres for another branch or customer. */}
      <MapView key={`${branch.id}:${customer?.id ?? ''}`} center={start ? [start.lat, start.lng] : FALLBACK_CENTER} zoom={14}
        className="h-52" markers={markers} onMapClick={(lat, lng) => onChange({ ...value, pin: { lat, lng } })} />
    </div>
  );
}
