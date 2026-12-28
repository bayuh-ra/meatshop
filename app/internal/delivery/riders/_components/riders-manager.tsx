'use client';

// Riders: the roster, COD remittance and Payout statements all come from the database.

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Banknote, Bike, Download, Plus, ReceiptText } from 'lucide-react';
import { useCodOverview } from '@/hooks/use-cod';
import { useRiders } from '@/hooks/use-riders';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { RiderBranch, RiderRow } from '@/types/rider';
import { ICON, OSWALD, OwnRidersTab, RiderDrawer, exportRiders } from './own';
import { RiderForm } from './rider-form';
import { CodTab } from './cod';
import { PayTab } from './pay';

type TabKey = 'riders' | 'cod' | 'payouts';
const TAB_KEYS: TabKey[] = ['riders', 'cod', 'payouts'];
const noopSubscribe = () => () => {};
const urlParam = (name: string) => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get(name));

type Props = {
  riders: RiderRow[];
  branches: RiderBranch[];
  /** `cash`: may see COD cash figures. */
  perms: { create: boolean; update: boolean; remit: boolean; cash: boolean };
};

export function RidersManager({ riders: initial, branches, perms }: Props) {
  const { data: riders = [] } = useRiders(initial);
  const dialog = useFormDialog<RiderRow>();
  const { data: cod } = useCodOverview(perms.cash);
  // ?tab= and ?rider= are read only after hydration so the server render matches the first client render (same as Inventory).
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [picked, setPicked] = useState<TabKey | null>(null);
  const wanted: TabKey = picked ?? (hydrated ? (TAB_KEYS.find((k) => k === urlParam('tab')) ?? 'riders') : 'riders');
  // Payout figures need riders:update and cash figures need perms.cash, so those tabs are not offered without them.
  const allowed: Record<TabKey, boolean> = { riders: true, cod: perms.cash, payouts: perms.update };
  const tab: TabKey = allowed[wanted] ? wanted : 'riders';
  const [codPicked, setCodPicked] = useState<string | null | undefined>(undefined);
  const codSel = codPicked !== undefined ? codPicked : hydrated ? urlParam('rider') : null;
  const [openId, setOpenId] = useState<string | null>(null);

  /** Switch tab (optionally selecting a rider on the COD tab) and keep ?tab= / ?rider= in the address bar. */
  const setTab = (t: TabKey, rider?: string | null) => {
    setPicked(t);
    if (rider !== undefined) setCodPicked(rider);
    const url = new URL(window.location.href);
    if (t === 'riders') url.searchParams.delete('tab');
    else url.searchParams.set('tab', t);
    const r = t === 'cod' ? (rider !== undefined ? rider : codSel) : null;
    if (r) url.searchParams.set('rider', r);
    else url.searchParams.delete('rider');
    window.history.replaceState(null, '', url);
  };

  const holders = cod?.holders ?? [];
  const openRider = riders.find((r) => r.id === openId);
  const count = (status: RiderRow['status']) => riders.filter((r) => r.status === status).length;

  const tabs: { key: TabKey; label: string; icon: typeof Bike; badge?: ReactNode }[] = [
    { key: 'riders', label: 'Own riders', icon: Bike, badge: <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#ece4dd] text-[#5b4f4b] text-[11px] font-semibold inline-flex items-center justify-center">{riders.length}</span> },
    ...(perms.cash ? [{ key: 'cod' as const, label: 'COD remittance', icon: Banknote, badge: holders.length > 0 ? <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#e08a2e] text-white text-[11px] font-semibold inline-flex items-center justify-center" aria-label={`${holders.length} riders holding COD`}>{holders.length}</span> : undefined }] : []),
    ...(perms.update ? [{ key: 'payouts' as const, label: 'Payout statements', icon: ReceiptText }] : []),
  ];

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={`${riders.length} ${riders.length === 1 ? 'rider' : 'riders'}`}
        title="Riders"
        description="The shop's own riders. To stop using one, suspend them (riders are never deleted, because orders refer to them)."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => exportRiders(riders)}>
              <Download /> Export
            </Button>
            {perms.create && (
              <Button onClick={() => dialog.open()}>
                <Plus /> Add rider
              </Button>
            )}
          </div>
        }
      />

      <div className="mb-5 grid grid-cols-3 rounded-xl border border-[#eadfd6] bg-white overflow-hidden divide-x divide-[#f0e8e2]">
        <KpiCell label="Online" value={count('online')} />
        <KpiCell label="Offline" value={count('offline')} />
        <KpiCell label="Suspended" value={count('suspended')} />
      </div>

      {/* Tabs */}
      <nav aria-label="Rider sections" className="mb-5 border-b border-[#e8ddd4] overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
        <div role="tablist" className="flex gap-1 min-w-max">
          {tabs.map((t) => {
            const on = t.key === tab;
            const Icon = t.icon;
            return (
              <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => setTab(t.key)}
                className={cn('relative inline-flex items-center gap-2 h-11 px-3 sm:px-4 text-sm whitespace-nowrap transition-colors',
                  on ? 'font-semibold text-primary' : 'font-medium text-[#5b4f4b] hover:text-[#1d1716]')}>
                <Icon className="w-4 h-4" {...ICON} />{t.label}{t.badge}
                {on && <span className="absolute left-2 right-2 -bottom-px h-[2px] rounded-full bg-primary" aria-hidden />}
              </button>
            );
          })}
        </div>
      </nav>

      {tab === 'riders' && <OwnRidersTab riders={riders} onOpen={setOpenId} />}
      {tab === 'cod' && <CodTab riders={riders} canEdit={perms.remit} selectedId={codSel} onSelect={(id) => setTab('cod', id)} />}
      {tab === 'payouts' && <PayTab riders={riders} canSeeCash={perms.cash} onCod={(id) => setTab('cod', id)} />}

      {openRider && <RiderDrawer key={openRider.id} rider={openRider} canEdit={perms.update} onEdit={() => { setOpenId(null); dialog.open(openRider); }} onClose={() => setOpenId(null)} />}
      <RiderForm isOpen={dialog.isOpen} rider={dialog.record} branches={branches} onClose={dialog.close} />
    </div>
  );
}

function KpiCell({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="px-4 py-3 min-w-0">
      <p className="text-xs text-gray-500 truncate">{label}</p>
      <p className="mt-0.5 text-2xl leading-tight font-semibold tabular-nums text-[#1d1716]" style={OSWALD}>{value}</p>
    </div>
  );
}
