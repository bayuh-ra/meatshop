'use client';

import { useState } from 'react';
import { Bike, LogOut, Store } from 'lucide-react';
import { toast } from 'sonner';
import { VEHICLE_LABEL } from '@/components/delivery/helpers';
import { riderErrorMessage, useUpdateRiderMe } from '@/hooks/use-rider-app';
import { useLogout } from './logout-button';
import { useRider } from './rider-shell';
import { Confirm, PageTitle, Segmented, card, initials } from './ui';
import { cn } from '@/lib/utils';

export function RiderProfile() {
  const { rider: r } = useRider();
  const update = useUpdateRiderMe();
  const logout = useLogout();
  const [outOpen, setOutOpen] = useState(false);
  const rows = [
    { icon: Bike, label: 'Vehicle', value: `${VEHICLE_LABEL[r.vehicle]} · ${r.plateNo}` },
    { icon: Store, label: 'Branch', value: r.branchName ?? '—' },
  ];

  return (
    <div className="space-y-5">
      <PageTitle>Profile</PageTitle>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4">
          <section aria-label="Rider" className={cn(card, 'flex items-center gap-4 p-4 sm:p-5')}>
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand-ink text-xl font-bold text-white sm:h-[74px] sm:w-[74px] sm:text-2xl">{initials(r.name)}</div>
            <div className="min-w-0">
              <p className="truncate text-xl font-semibold text-brand-ink sm:text-2xl">{r.name}</p>
              <p className="text-sm text-stone-600 sm:text-[15px]">{r.phone ? `${r.phone} · ` : ''}Shop rider</p>
            </div>
          </section>

          <section aria-label="Details" className={cn(card, 'divide-y divide-[#eadfd6]')}>
            {rows.map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex min-h-14 items-center gap-3 px-4 py-3 sm:px-5">
                <Icon className="h-5 w-5 shrink-0 text-stone-500" strokeWidth={1.5} />
                <span className="text-[15px] text-stone-600">{label}</span>
                <span className="ml-auto min-w-0 text-right text-[15px] font-semibold text-brand-ink">{value}</span>
              </div>
            ))}
          </section>
        </div>

        <div className="space-y-4">
          <section aria-labelledby="prefs" className={cn(card, 'overflow-hidden')}>
            <h2 id="prefs" className="border-b border-[#eadfd6] px-4 py-4 text-[17px] font-semibold text-brand-ink sm:px-5">Preferences</h2>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
              <span className="text-[15px] text-brand-ink">Navigation app</span>
              <Segmented label="Navigation app" value={r.navApp} onChange={(navApp) => update.mutate({ navApp }, { onError: (err) => toast.error(riderErrorMessage(err)) })}
                options={[{ value: 'google', label: 'Google Maps' }, { value: 'waze', label: 'Waze' }]} />
            </div>
          </section>

          <button type="button" onClick={() => setOutOpen(true)} className={cn(card, 'flex min-h-14 w-full items-center justify-center gap-2 text-[17px] font-semibold text-primary hover:bg-[#fbf3ef]')}>
            <LogOut className="h-5 w-5" /> Log out
          </button>
        </div>
      </div>

      <Confirm open={outOpen} onOpenChange={setOutOpen} title="Log out?" tone="dark"
        body="Log in again to see your jobs." confirm="Log out" onConfirm={logout} />
    </div>
  );
}
