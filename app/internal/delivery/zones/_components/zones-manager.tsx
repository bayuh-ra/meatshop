'use client';

// Delivery zones of one branch: list, on/off, add and edit, map rings and a fee calculator.

import { useState } from 'react';
import { Calculator, Lightbulb, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import type { DeliveryZoneRow, ZoneBranch } from '@/types/delivery-zone';
import { useDeliveryZones, useUpdateDeliveryZone } from '@/hooks/use-delivery-zones';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { computeDeliveryFee } from '@/lib/orders/delivery-fee';
import { errorMessage } from '@/lib/api-client';
import { MapView, type MapCircle, type MapMarker } from '@/components/map-view';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { GreenToggle } from '@/app/internal/catalog/_components/ui';
import { cn } from '@/lib/utils';
import { feeSummary, money, overlapping, rangeText } from './zone-format';
import { ZoneForm } from './zone-form';

const cardCls = 'rounded-2xl border border-[#eadfd6] bg-[#fffdfb] min-w-0';
const inputCls = 'w-full h-11 rounded-lg border border-[#e3d6cc] bg-white px-3 text-[15px] text-[#1d1716] outline-none focus:border-primary/50 focus:ring-4 focus:ring-primary/10';

/** Branch names go into the map's HTML markers and tooltips. */
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Point `km` east of the branch. */
const pointAt = (lat: number, lng: number, km: number) => ({ lat, lng: lng + km / (111.32 * Math.cos((lat * Math.PI) / 180)) });

type Props = {
  zones: DeliveryZoneRow[];
  branches: ZoneBranch[];
  perms: { create: boolean; update: boolean };
};

export function ZonesManager({ zones: initial, branches, perms }: Props) {
  const { data: allZones = [] } = useDeliveryZones(initial);
  const update = useUpdateDeliveryZone();
  const dialog = useFormDialog<DeliveryZoneRow>();
  const [branchId, setBranchId] = useState(branches[0]?.id);
  const [km, setKm] = useState(2.5);
  const [subtotal, setSubtotal] = useState('850');

  const branch = branches.find((b) => b.id === branchId) ?? branches[0];
  if (!branch) return <p className="text-sm text-muted-foreground">No store branch yet. Add one in Branches first.</p>;

  const zones = allZones.filter((z) => z.branchId === branch.id);
  const active = zones.filter((z) => z.isActive);
  const maxKm = zones.length ? Math.max(...zones.map((z) => z.radiusKm)) : 0;
  const hasOuter = zones.some((z) => z.fromKm > 0);

  const toggle = (z: DeliveryZoneRow) => {
    const clash = z.isActive ? undefined : overlapping(zones, z.id, z.fromKm, z.radiusKm);
    if (clash) {
      toast.error(`Overlaps ${clash.name}`, { description: 'Change the km range first, or turn the other zone off.' });
      return;
    }
    update.mutate(
      { id: z.id, values: { isActive: !z.isActive } },
      { onSuccess: () => toast.success(`${z.name} turned ${z.isActive ? 'off' : 'on'}`), onError: (err) => toast.error(errorMessage(err)) },
    );
  };

  // Fee calculator: the same rules checkout uses.
  const subtotalCents = Math.round(Math.max(0, Number(subtotal) || 0) * 100);
  const fee = computeDeliveryFee(zones, { distanceKm: km, subtotalCents });
  const zone = zones.find((z) => z.id === fee.deliveryZoneId);

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={`${branch.name} (${branch.code})`}
        title="Zones & fees"
        description="Fees and delivery areas by distance from the branch. To stop using a zone, switch it off."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {branches.length > 1 && (
              <select aria-label="Branch" className={cn(inputCls, 'w-auto pr-8')} value={branch.id} onChange={(e) => setBranchId(e.target.value)}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            )}
            {perms.create && (
              <Button onClick={() => dialog.open()}>
                <Plus /> Add zone
              </Button>
            )}
          </div>
        }
      />

      {!branch.deliveryEnabled && (
        <p className="mb-5 rounded-xl border border-[#eadfd6] bg-white px-4 py-3 text-sm text-[#5b4f4b]">
          Delivery service is off for {branch.name} (pickup only). Zones apply once it is turned on in Branches.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)] gap-5 items-start">
        <div className="space-y-5 min-w-0">
          <section className={cardCls}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 sm:px-5 py-4 border-b border-[#f0e8e2]">
              <h2 className="text-base font-semibold text-[#1d1716]">Delivery zones</h2>
              <span className="text-sm text-gray-500">
                {active.length} active{active.length ? ` · up to ${Math.max(...active.map((z) => z.radiusKm))} km` : ''}
              </span>
            </div>
            {zones.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-gray-500">No delivery zones yet for this branch.</p>
            ) : (
              <ul className="divide-y divide-[#f0e8e2]">
                {zones.map((z) => (
                  <li key={z.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 sm:px-5 py-4">
                    <div className="flex-1 min-w-[min(100%,16rem)]">
                      <p className={cn('font-bold break-words', z.isActive ? 'text-[#1d1716]' : 'text-gray-500')}>
                        {z.name}
                        <span className="ml-2 inline-block align-middle rounded-md bg-[#f1ebe6] px-1.5 py-0.5 text-[11px] font-medium text-gray-600">{rangeText(z)}</span>
                      </p>
                      <p className="mt-0.5 text-[13px] text-gray-500 break-words">
                        {feeSummary(z)} · min {money(z.minOrderCents)}
                        {z.freeAboveCents !== null ? ` · free above ${money(z.freeAboveCents)}` : ''} · ETA {z.etaMins} min
                      </p>
                    </div>
                    <div className="flex items-center gap-4 ml-auto">
                      <GreenToggle checked={z.isActive} disabled={!perms.update || update.isPending} label={`${z.name} active`} onChange={() => toggle(z)} />
                      {perms.update && (
                        <Button variant="outline" onClick={() => dialog.open(z)}>
                          <Pencil /> Edit
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {!hasOuter && zones.length > 0 && perms.create && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 sm:px-5 py-3.5 border-t border-[#f0e8e2] bg-[#fbf7f3] rounded-b-2xl">
                <div className="flex items-start gap-2.5 flex-1 min-w-0">
                  <Lightbulb className="w-4 h-4 mt-0.5 text-primary shrink-0" />
                  <p className="text-[13px] text-[#5b4f4b]">One zone charges the same rule everywhere up to {maxKm} km. Add an outer ring to set a higher minimum or a longer ETA for far barangays.</p>
                </div>
                <Button variant="outline" onClick={() => dialog.open()}>Add outer ring</Button>
              </div>
            )}
          </section>

          <ZoneMap branch={branch} active={active} km={km} />
        </div>

        <section className={cn(cardCls, 'p-4 sm:p-5')}>
          <h2 className="flex items-center gap-2 text-base font-semibold text-[#1d1716]">
            <Calculator className="w-4 h-4 text-primary" /> Fee calculator
          </h2>
          <div className="mt-4 space-y-4">
            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <label htmlFor="calc-km" className="text-sm font-medium text-[#3d3432]">Distance from {branch.name}</label>
                <span className="text-sm font-semibold text-[#1d1716] tabular-nums">{km} km</span>
              </div>
              <input id="calc-km" type="range" min={0} max={Math.max(10, maxKm)} step={0.1} value={km} onChange={(e) => setKm(Number(e.target.value))} className="w-full accent-primary h-6" />
            </div>
            <label className="block">
              <span className="block text-sm font-medium text-[#3d3432] mb-1.5">Basket subtotal (₱)</span>
              <input type="number" inputMode="decimal" min={0} className={inputCls} value={subtotal} onChange={(e) => setSubtotal(e.target.value)} />
            </label>

            <div className="rounded-xl border border-[#efe4da] bg-[#f7f1ec] p-4">
              {!zone ? (
                <>
                  <p className="font-semibold text-primary">Outside delivery zones</p>
                  <p className="mt-0.5 text-[13px] text-gray-500">No active zone of {branch.name} covers {km} km.</p>
                </>
              ) : (
                <>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-medium text-[#3d3432]">Delivery fee</span>
                    <span className="text-3xl font-bold text-primary tabular-nums leading-none">{money(fee.deliveryFeeCents)}</span>
                  </div>
                  <p className="mt-2 text-[13px] text-gray-500 break-words">{zone.name} · {feeSummary(zone)} · ETA {zone.etaMins} min</p>
                  {zone.freeAboveCents !== null && (
                    <p className="mt-1.5 text-[13px] font-medium text-[#1f6b3f]">
                      {subtotalCents >= zone.freeAboveCents ? 'Free delivery applies' : `${money(zone.freeAboveCents - subtotalCents)} more for free delivery`}
                    </p>
                  )}
                  {fee.belowMinOrder && <p className="mt-1.5 text-[13px] font-medium text-primary">Below the {money(zone.minOrderCents)} minimum</p>}
                </>
              )}
            </div>
          </div>
        </section>
      </div>

      <ZoneForm isOpen={dialog.isOpen} zone={dialog.record} zones={zones} branch={branch} onClose={dialog.close} />
    </div>
  );
}

/** Radius rings of the active zones, and the fee calculator's point. */
function ZoneMap({ branch, active, km }: { branch: ZoneBranch; active: DeliveryZoneRow[]; km: number }) {
  const { lat, lng } = branch;
  if (lat === null || lng === null) {
    return (
      <p className={cn(cardCls, 'px-5 py-8 text-center text-sm text-gray-500')}>
        {branch.name} has no map pin yet, so there is no map. Until it does, checkout cannot measure distance: it uses the innermost zone and charges the base fee only for per-km zones.
      </p>
    );
  }

  const circles: MapCircle[] = [...active].reverse().map((z) => z.fromKm > 0
    ? { lat, lng, radiusKm: z.radiusKm, innerKm: z.fromKm, color: '#e10600', fillOpacity: 0.035, weight: 1.5, dashed: true }
    : { lat, lng, radiusKm: z.radiusKm, color: '#e10600', fillOpacity: 0.09, weight: 2 });
  const ringLabels: MapMarker[] = [...new Set(active.map((z) => z.radiusKm))].map((r) => ({
    id: `ring-${r}`, ...pointAt(lat, lng, r), label: '', size: [56, 22],
    html: `<div style="display:flex;justify-content:center"><span style="background:#fff;color:#e10600;font:600 11px/1 Inter,system-ui,sans-serif;padding:5px 8px;border-radius:999px;box-shadow:0 1px 4px rgba(0,0,0,.18);white-space:nowrap">${r} km</span></div>`,
  }));
  const markers: MapMarker[] = [
    ...ringLabels,
    {
      id: 'calc', ...pointAt(lat, lng, km), label: '', size: [14, 14], z: 500, title: `Fee calculator point · ${km} km`,
      html: '<div style="width:14px;height:14px;border-radius:999px;background:#1a1a1a;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)"></div>',
    },
    {
      id: branch.id, lat, lng, label: '', size: [34, 34], z: 1000, title: escapeHtml(branch.name),
      html: `<div style="width:34px;height:34px;border-radius:9px;background:#e10600;color:#fff;display:flex;align-items:center;justify-content:center;font:700 17px/1 var(--font-oswald),sans-serif;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)">${escapeHtml(branch.name.charAt(0))}</div>`,
    },
  ];

  return (
    <section className={cn(cardCls, 'overflow-hidden')}>
      <MapView key={branch.id} center={[lat, lng]} zoom={12} markers={markers} circles={circles} frameClass="" className="h-[320px] lg:h-[480px]" />
    </section>
  );
}
