'use client';

// Order desk → End of Day. Figures come from real orders (services/end-of-day.ts). COD cash is received with
// the same panel as Riders → COD. The counted drawer cash, sign-off and lock are kept in this browser only:
// there is no table for them yet.
import { useState } from 'react';
import { Banknote, Bike, HandCoins, Lock, LockOpen, ReceiptText, RotateCcw, ShieldCheck, ShoppingBag } from 'lucide-react';
import { toast } from 'sonner';
import { DashboardLayout } from '@/app/internal/_components/dashboard-layout';
import { CodTab, pesos } from '@/app/internal/delivery/riders/_components/cod';
import { STATUS_LABEL } from '@/app/internal/orders/[id]/_components/parts';
import { AccessDenied, Panel, StatCard, inputClass, selectClass } from '@/components/common';
import { useIdentity } from '@/components/rbac/identity';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useBranches } from '@/hooks/use-branches';
import { useDaySummary } from '@/hooks/use-day-summary';
import { useRiders } from '@/hooks/use-riders';
import { errorMessage } from '@/lib/api-client';
import { dayLabel, manilaDateTime, manilaToday } from '@/lib/manila-date';
import { cn } from '@/lib/utils';
import type { OrderStatus } from '@/prisma/generated/enums';
import type { DaySummary } from '@/types/end-of-day';

const ICON = { strokeWidth: 1.75 };
const DONE: OrderStatus[] = ['delivered', 'collected', 'cancelled'];
const VALUE = 'text-lg sm:text-2xl text-primary break-words';

interface DayState {
  signedBy?: string;
  signedAt?: string;
  locked: boolean;
  lockedAt?: string;
  lockedBy?: string;
  /** Centavos counted in the counter drawer. */
  countedCents?: number;
  log: { at: string; by: string; text: string }[];
}
const EMPTY: DayState = { locked: false, log: [] };

function loadDay(key: string): DayState {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as DayState) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

export default function EndOfDayPage() {
  const identity = useIdentity();
  const permissions = identity?.access?.permissions ?? [];
  const canRead = permissions.includes('orders:read');
  const allBranches = identity?.access?.isAllBranches ?? false;
  const [branchId, setBranchId] = useState('');
  const date = manilaToday();
  const summary = useDaySummary(date, branchId, canRead);
  const [riderId, setRiderId] = useState<string | null>(null);

  if (!canRead) {
    return <DashboardLayout title="End of Day" eyebrow="Order desk" hideBranch><AccessDenied permission="orders:read" /></DashboardLayout>;
  }

  const data = summary.data;

  return (
    <DashboardLayout title="End of Day" eyebrow="Order desk" hideBranch>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <h1 className="text-2xl font-bold text-gray-900">{dayLabel(date, date)}</h1>
        {allBranches && <BranchSelect value={branchId} onChange={setBranchId} />}
      </div>

      {summary.isError && <p role="alert" className="mb-5 text-sm text-red-700">{errorMessage(summary.error)}</p>}
      {!data ? (
        !summary.isError && <p className="py-10 text-center text-sm text-gray-500">Loading…</p>
      ) : (
        <>
          <Figures data={data} />
          {/* An all-branches view has no single day to sign off. Keyed so each branch day loads its own record. */}
          <DayClose key={`${branchId}-${date}`} storageKey={`jovannes-eod-${branchId || 'own'}-${date}`} data={data}
            by={identity?.name ?? ''} canClose={permissions.includes('orders:update')} needsBranch={allBranches && !branchId} date={date} />
        </>
      )}

      {permissions.includes('riders:read') && (
        <section className="mt-6">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-gray-900">
            <Bike className="w-4 h-4 text-primary" {...ICON} />Rider cash (COD){allBranches && ' · all branches'}
          </h2>
          <Remittance canEdit={permissions.includes('riders:update')} selectedId={riderId} onSelect={setRiderId} />
        </section>
      )}
    </DashboardLayout>
  );
}

/** Its own component: only all-branches staff may ask for the branch list. */
function BranchSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { data: branches } = useBranches();
  return (
    <select aria-label="Branch" value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
      <option value="">All branches</option>
      {(branches ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
    </select>
  );
}

/** Its own component: only staff who may see riders ask for them. */
function Remittance({ canEdit, selectedId, onSelect }: { canEdit: boolean; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const riders = useRiders();
  if (!riders.data) return <p className="text-sm text-gray-500">{riders.isError ? errorMessage(riders.error) : 'Loading…'}</p>;
  return <CodTab riders={riders.data} canEdit={canEdit} selectedId={selectedId} onSelect={onSelect} />;
}

function Figures({ data }: { data: DaySummary }) {
  const statuses = Object.entries(data.countsByStatus) as [OrderStatus, number][];
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4 mb-5">
        <StatCard valueClass={VALUE} title="Orders placed" value={data.ordersToday} sub="Today" icon={<ShoppingBag className="w-5 h-5" {...ICON} />} />
        <StatCard valueClass={VALUE} title="Sales" value={pesos(data.salesToday)} sub="Delivered or collected today, net of refunds" icon={<ReceiptText className="w-5 h-5" {...ICON} />} />
        <StatCard valueClass={VALUE} title="COD held by riders" value={pesos(data.codHeld)} sub="Not yet remitted, any day" accent="border-l-orange-400" icon={<HandCoins className="w-5 h-5" {...ICON} />} />
        <StatCard valueClass={VALUE} title="COD remitted" value={pesos(data.codRemitted)} sub="Received today" accent="border-l-green-500" icon={<Banknote className="w-5 h-5" {...ICON} />} />
        <StatCard valueClass={VALUE} title="Refunds" value={pesos(data.refunds)} sub="Recorded today" accent="border-l-[#dc2626]" icon={<RotateCcw className="w-5 h-5" {...ICON} />} />
      </div>

      <Panel title="Orders placed today, by status" bodyClass="p-0" className="mb-5">
        {statuses.length === 0 ? <p className="px-5 py-4 text-sm text-gray-500">No orders placed today.</p> : (
          <Table>
            <TableHeader><TableRow><TableHead className="pl-5">Status</TableHead><TableHead className="text-right pr-5">Orders</TableHead></TableRow></TableHeader>
            <TableBody>
              {statuses.map(([status, n]) => (
                <TableRow key={status}><TableCell className="pl-5">{STATUS_LABEL[status]}</TableCell><TableCell className="text-right pr-5 font-semibold">{n}</TableCell></TableRow>
              ))}
            </TableBody>
            <TableFooter><TableRow><TableCell className="pl-5 font-semibold">Total</TableCell><TableCell className="text-right pr-5 font-semibold">{data.ordersToday}</TableCell></TableRow></TableFooter>
          </Table>
        )}
      </Panel>
    </>
  );
}

/** Counter cash count, manager sign-off and day lock. */
function DayClose({ storageKey, data, by, canClose, needsBranch, date }: {
  storageKey: string; data: DaySummary; by: string; canClose: boolean; needsBranch: boolean; date: string;
}) {
  // Only rendered once the figures have loaded, so always in the browser.
  const [day, setDay] = useState(() => loadDay(storageKey));
  const [counted, setCounted] = useState(() => (day.countedCents === undefined ? '' : (day.countedCents / 100).toFixed(2)));
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reason, setReason] = useState('');

  if (needsBranch) return <p className="text-sm text-gray-500">Choose a branch to count its drawer, sign off and lock its day.</p>;

  const open = (Object.entries(data.countsByStatus) as [OrderStatus, number][])
    .reduce((t, [status, n]) => (DONE.includes(status) ? t : t + n), 0);
  const variance = day.countedCents === undefined ? undefined : day.countedCents - data.counterCash;

  /** Saves the change with a line in this browser's day log. */
  const record = (change: Partial<DayState>, text: string) => {
    const next = { ...day, ...change, log: [...day.log, { at: new Date().toISOString(), by, text }] };
    setDay(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* storage blocked: kept until the page closes */ }
  };
  const saveCounted = () => {
    const countedCents = Math.round(Number(counted) * 100);
    if (counted === '' || !(countedCents >= 0)) return;
    record({ countedCents }, `Counter cash counted ${pesos(countedCents)} (expected ${pesos(data.counterCash)})`);
    toast.success('Counter cash recorded');
  };
  const signOff = () => record(
    { signedBy: by, signedAt: new Date().toISOString() },
    `Sign-off: sales ${pesos(data.salesToday)}, riders holding ${pesos(data.codHeld)}`,
  );
  const lockDay = () => record({ locked: true, lockedBy: by, lockedAt: new Date().toISOString() }, 'Day locked');
  const reopen = () => {
    record({ locked: false, signedBy: undefined, signedAt: undefined }, `Day reopened: ${reason.trim()}`);
    setReason('');
    setReopenOpen(false);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Panel title="Counter cash (pickups)">
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-gray-500">Expected, before refunds</dt><dd className="font-semibold">{pesos(data.counterCash)}</dd></div>
          <div className="flex items-center justify-between gap-2"><dt className="text-gray-500">Counted</dt>
            <dd className="flex items-center gap-1.5">
              <input type="number" min={0} step="0.01" aria-label="Counted cash in pesos" value={counted} disabled={day.locked} onChange={(e) => setCounted(e.target.value)} placeholder="0.00" className={cn(inputClass, 'h-8 w-32 text-right')} />
              <Button size="sm" variant="outline" className="h-8" disabled={day.locked || counted === ''} onClick={saveCounted}>Save</Button>
            </dd></div>
          {variance !== undefined && (
            <div className={cn('flex justify-between rounded-lg px-3 py-2', variance === 0 ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700')}>
              <dt>Variance</dt><dd className="font-semibold">{variance > 0 ? '+' : ''}{pesos(variance)}</dd>
            </div>
          )}
        </dl>
      </Panel>

      <Panel title="Manager sign-off">
        {open > 0 && !day.locked && (
          <p className="mb-3 text-sm rounded-xl border border-amber-200 bg-amber-50 text-amber-900 px-4 py-2.5">{open} of today’s orders {open === 1 ? 'is' : 'are'} still open. Complete or cancel before locking.</p>
        )}
        <p className="text-sm text-gray-500">
          {day.signedBy ? `Signed off by ${day.signedBy} · ${manilaDateTime(day.signedAt!)}` : 'Not signed off yet.'}
          {day.locked && ` Locked by ${day.lockedBy} · ${manilaDateTime(day.lockedAt!)}.`}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {!day.locked && !day.signedBy && <Button variant="outline" onClick={signOff} disabled={!canClose}><ShieldCheck className="w-4 h-4" {...ICON} />Sign off</Button>}
          {day.locked
            ? <Button variant="outline" onClick={() => setReopenOpen(true)} disabled={!canClose}><LockOpen className="w-4 h-4" {...ICON} />Reopen day</Button>
            : <Button onClick={lockDay} disabled={!day.signedBy || !canClose}><Lock className="w-4 h-4" {...ICON} />Lock day</Button>}
        </div>
        <p className="mt-3 text-xs text-gray-400">The count, sign-off and lock are saved on this device only.</p>
        {day.log.length > 0 && (
          <div className="mt-3 border-t border-gray-100 pt-3 space-y-1.5 max-h-56 overflow-y-auto">
            {[...day.log].reverse().map((l, i) => (
              <p key={i} className="text-xs text-gray-600"><span className="text-gray-400">{manilaDateTime(l.at)}</span> · {l.by}: {l.text}</p>
            ))}
          </div>
        )}
      </Panel>

      <Dialog open={reopenOpen} onOpenChange={setReopenOpen}>
        <DialogContent className="w-[calc(100%-1.5rem)] p-4 sm:p-6">
          <DialogHeader><DialogTitle>Reopen {date}</DialogTitle><DialogDescription>The reason is kept in this device’s day log. The sign-off is cleared and must be repeated.</DialogDescription></DialogHeader>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is the day being reopened? (e.g. late COD remittance from rider)" rows={3} />
          <DialogFooter><Button variant="outline" onClick={() => setReopenOpen(false)}>Cancel</Button><Button disabled={reason.trim().length < 4} onClick={reopen}>Reopen day</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
