'use client';

// Riders page → "Own riders" tab: the rider list and the rider drawer (real data, see hooks/use-riders.ts).
// The demo-store helpers at the top are only for the COD remittance and Payout tabs, which are not connected yet.
import { useState } from 'react';
import { ChevronLeft, ChevronRight, MessageSquare, Phone, Search, X, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { addAudit, currentUserName, mutate, uid } from '@/contexts/store';
import { exportCsv, peso } from '@/lib/logic';
import type { AppState, Order, Rider } from '@/types';
import type { RiderRow, RiderStatus } from '@/types/rider';
import { VEHICLE_LABEL, riderJobs } from '@/components/delivery/helpers';
import { useUpdateRider } from '@/hooks/use-riders';
import { errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';

export const ICON = { strokeWidth: 1.75 };
export const OSWALD = { fontFamily: 'var(--font-oswald)' } as const;

// ---------------- Demo-store helpers (COD + Payout tabs) ----------------
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
export const sameDay = (iso: string | undefined, now: number) => !!iso && new Date(iso).toDateString() === new Date(now).toDateString();
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const areaOf = (o: Order) => {
  const parts = (o.address?.line ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 2] : parts[0] ?? '—';
};

export type RiderState = 'busy' | 'free' | 'offline' | 'suspended' | 'pending';
export interface RiderView { r: Rider; state: RiderState; load: number }

export function riderView(s: AppState, r: Rider): RiderView {
  const load = riderJobs(s, r.id).length;
  const state: RiderState = r.status === 'online' ? (load > 0 ? 'busy' : 'free') : r.status;
  return { r, state, load };
}

export const STATE: Record<RiderState, { label: string; cls: string; dot: string }> = {
  busy: { label: 'On delivery', cls: 'bg-[#fdf1e3] text-[#b8641a]', dot: '#e08a2e' },
  free: { label: 'Available', cls: 'bg-[#e8f4eb] text-[#1f6b3f]', dot: '#2f9e5b' },
  offline: { label: 'Offline', cls: 'bg-[#f1ece8] text-[#6b5f5a]', dot: '#9a8f8a' },
  suspended: { label: 'Suspended', cls: 'bg-[#fdecec] text-primary', dot: '#e10600' },
  pending: { label: 'Pending', cls: 'bg-[#fdf4ea] text-primary', dot: '#b45309' },
};

export const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Delivered COD orders whose cash the rider still holds: today's COD deliveries, newest first, until they cover codHeld.
 * `since` = when the oldest of them was delivered (falls back to the seed's codSince).
 */
export function heldCod(s: AppState, r: Rider, now: number) {
  const list: Order[] = [];
  let sum = 0;
  if (r.codHeld > 0) {
    const today = s.orders
      .filter((o) => o.riderId === r.id && o.paymentMethod === 'cod' && o.status === 'delivered' && sameDay(o.completedAt, now))
      .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
    for (const o of today) {
      if (sum >= r.codHeld - 0.01) break;
      list.push(o);
      sum += o.total;
    }
  }
  list.reverse();
  return { orders: list, count: list.length || r.codOrders || (r.codHeld > 0 ? 1 : 0), since: list[0]?.completedAt ?? r.codSince };
}

/**
 * Rider hands over COD cash. Less than expected = shortfall (audit entry, the rest stays on codHeld);
 * more than expected = overage (audit entry, nothing left held).
 */
export function recordRemittance(r: Rider, amount: number, method: 'cash' | 'gcash', orders: number) {
  const expected = r.codHeld;
  const amt = round2(amount);
  const short = Math.max(0, round2(expected - amt));
  const over = Math.max(0, round2(amt - expected));
  mutate((d) => {
    const x = d.riders.find((y) => y.id === r.id);
    if (!x) return;
    x.codHeld = short;
    if (!short) { x.codOrders = undefined; x.codSince = undefined; }
    const via = method === 'gcash' ? 'GCash' : 'cash';
    addAudit(d, { module: 'Riders', action: 'COD remitted', detail: `${r.name} handed over ${peso(amt)} (${via}) to branch`, oldValue: peso(expected), newValue: peso(short) });
    if (short > 0) addAudit(d, { module: 'Riders', action: 'COD shortfall', detail: `${r.name} handed over ${peso(amt)} of ${peso(expected)} expected — ${peso(short)} still held`, oldValue: peso(expected), newValue: peso(amt) });
    if (over > 0) addAudit(d, { module: 'Riders', action: 'COD overage', detail: `${r.name} handed over ${peso(amt)}, ${peso(over)} more than the ${peso(expected)} expected`, oldValue: peso(expected), newValue: peso(amt) });
    d.remittances = [{ id: uid('rem'), riderId: r.id, riderName: r.name, amount: amt, method, orders: Math.max(1, orders), at: new Date().toISOString(), by: currentUserName(d), shortBy: short || undefined }, ...(d.remittances ?? [])];
  });
  if (short > 0) toast.warning(`${peso(amt)} recorded · ${peso(short)} short`, { description: `${r.name} still holds ${peso(short)}. Logged in the audit trail.` });
  else if (over > 0) toast.warning(`${peso(amt)} recorded · ${peso(over)} over`, { description: `${r.name} handed over more than expected. Logged in the audit trail.` });
  else toast.success(`${peso(amt)} remittance recorded`, { description: r.name });
}

// ---------------- Small pieces ----------------
export function Avatar({ name, dot, dim, size = 'md' }: { name: string; dot?: string; dim?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const lg = size === 'lg';
  const sm = size === 'sm';
  return (
    <span className="relative shrink-0">
      <span className={cn('rounded-full flex items-center justify-center', lg ? 'w-14 h-14 text-lg' : sm ? 'w-8 h-8 text-xs' : 'w-10 h-10 text-sm', dim ? 'bg-[#efe8e2] text-gray-400' : 'bg-brand-ink text-white')} style={OSWALD}>{initials(name)}</span>
      {dot && <span aria-hidden className={cn('absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-[#fffdfb]', lg ? 'w-4 h-4' : sm ? 'w-2.5 h-2.5' : 'w-3 h-3')} style={{ background: dot }} />}
    </span>
  );
}

// ---------------- Roster ----------------
const STATUS: Record<RiderStatus, { label: string; cls: string; dot: string }> = {
  online: { label: 'Online', cls: STATE.free.cls, dot: STATE.free.dot },
  offline: { label: 'Offline', cls: STATE.offline.cls, dot: STATE.offline.dot },
  suspended: { label: 'Suspended', cls: STATE.suspended.cls, dot: STATE.suspended.dot },
};

function StatusChip({ status }: { status: RiderStatus }) {
  const st = STATUS[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 h-6 text-xs font-semibold whitespace-nowrap', st.cls)}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: st.dot }} />{st.label}
    </span>
  );
}

export function exportRiders(riders: RiderRow[]) {
  if (!riders.length) return toast.info('Nothing to export');
  exportCsv(`riders-${new Date().toISOString().slice(0, 10)}.csv`, [
    ['Rider', 'Username', 'Email', 'Phone', 'Branch', 'Vehicle', 'Plate', 'Status'],
    ...riders.map((r) => [r.name, r.username ?? '', r.email, r.phone ?? '', r.branchName ?? '', VEHICLE_LABEL[r.vehicle], r.plateNo, STATUS[r.status].label]),
  ]);
  toast.success(`Exported ${plural(riders.length, 'rider')}`);
}

type Filter = 'all' | RiderStatus;
const FILTERS: { key: Filter; label: string; dot: string }[] = [
  { key: 'all', label: 'All', dot: '#1a1a1a' },
  ...(['online', 'offline', 'suspended'] as const).map((key) => ({ key, label: STATUS[key].label, dot: STATUS[key].dot })),
];
const PAGE_SIZES = [10, 25, 50, 100];

export function OwnRidersTab({ riders, onOpen }: { riders: RiderRow[]; onOpen: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);

  const t = q.trim().toLowerCase().replace(/\s+/g, '');
  const searched = riders.filter((r) => !t || `${r.name}${r.plateNo}${r.username ?? ''}${r.phone ?? ''}`.toLowerCase().replace(/\s+/g, '').includes(t));
  const match = (r: RiderRow, f: Filter) => f === 'all' || r.status === f;
  const rows = searched.filter((r) => match(r, filter));
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const cur = Math.min(page, pages);
  const start = (cur - 1) * size;
  const shown = rows.slice(start, start + size);
  const dim = (r: RiderRow) => r.status !== 'online';

  return (
    <section className="rounded-2xl border border-[#eadfd6] bg-[#fffdfb] min-w-0">
      <div className="px-3 sm:px-5 pt-4 pb-3 space-y-3">
        <label className="relative block w-full md:max-w-xs">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" {...ICON} />
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search name, plate, username, phone" aria-label="Search riders"
            className="h-11 w-full rounded-xl border border-[#eadfd6] bg-white pl-10 pr-3 text-sm placeholder:text-gray-400 outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10" />
        </label>
        <div role="group" aria-label="Filter riders" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const on = filter === f.key;
            return (
              <button key={f.key} type="button" aria-pressed={on} onClick={() => { setFilter(f.key); setPage(1); }}
                className={cn('inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-sm whitespace-nowrap transition-colors',
                  on ? 'bg-brand-ink border-brand-ink text-white font-semibold' : 'bg-white border-[#eadfd6] text-[#3d3230] hover:border-[#d9cabe]')}>
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: on && f.key === 'all' ? '#fff' : f.dot }} />{f.label}
                <span className={cn('tabular-nums', on ? 'text-white/80' : 'text-gray-500')}>{searched.filter((r) => match(r, f.key)).length}</span>
              </button>
            );
          })}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-gray-500 border-t border-[#f0e8e2]">{t ? 'No riders match your search.' : 'No riders here right now.'}</p>
      ) : (
        <>
          {/* Tablet / desktop: table */}
          <div className="hidden md:block overflow-x-auto border-t border-[#f0e8e2]">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-500">
                  <th className="pl-5 pr-3 py-2.5 font-semibold">Rider</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Vehicle</th>
                  <th className="px-3 py-2.5 font-semibold">Branch</th>
                  <th className="pr-5 py-2.5 w-8"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0e8e2] border-t border-[#f0e8e2]">
                {shown.map((r) => (
                  <tr key={r.id} tabIndex={0} onClick={() => onOpen(r.id)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(r.id); }}
                    className="cursor-pointer hover:bg-background focus-visible:bg-background outline-none">
                    <td className="pl-5 pr-3 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={r.name} dim={dim(r)} dot={STATUS[r.status].dot} />
                        <div className="min-w-0">
                          <p className="font-semibold truncate text-[#1d1716]">{r.name}</p>
                          <p className="text-xs text-gray-500 truncate">{[r.plateNo, r.username, r.phone].filter(Boolean).join(' · ')}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3"><StatusChip status={r.status} /></td>
                    <td className="px-3 py-3 text-[#3d3230]">{VEHICLE_LABEL[r.vehicle]}</td>
                    <td className="px-3 py-3 text-[#3d3230]">{r.branchName ?? '—'}</td>
                    <td className="pr-5 py-3 text-right text-gray-400"><ChevronRight className="w-4 h-4 inline" {...ICON} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone: stacked cards */}
          <ul className="md:hidden divide-y divide-[#f0e8e2] border-t border-[#f0e8e2]">
            {shown.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onOpen(r.id)} className="w-full text-left px-3 py-3 hover:bg-background">
                  <div className="flex items-center gap-3">
                    <Avatar name={r.name} dim={dim(r)} dot={STATUS[r.status].dot} />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold truncate text-[#1d1716]">{r.name}</p>
                      <p className="text-xs text-gray-500 truncate">{r.plateNo} · {VEHICLE_LABEL[r.vehicle]}</p>
                    </div>
                    <StatusChip status={r.status} />
                    <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" {...ICON} />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <ListFooter start={start} count={shown.length} total={rows.length} size={size} onSize={(n) => { setSize(n); setPage(1); }} page={cur} pages={pages} onPage={setPage} />
    </section>
  );
}

/** "Showing 1–10 of 24 riders", rows per page and the pager (same pattern as Inventory). */
function ListFooter({ start, count, total, size, onSize, page, pages, onPage }: {
  start: number; count: number; total: number; size: number; onSize: (n: number) => void; page: number; pages: number; onPage: (n: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-3 sm:px-5 py-3 border-t border-[#f0e8e2]">
      <span className="text-sm text-gray-500">{total ? `Showing ${start + 1}–${start + count} of ${total} ${total === 1 ? 'rider' : 'riders'}` : 'No riders'}</span>
      <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500 whitespace-nowrap">Rows per page</span>
          <div className="inline-flex rounded-xl bg-[#ece4dd] p-1" role="group" aria-label="Rows per page">
            {PAGE_SIZES.map((n) => (
              <button key={n} type="button" aria-pressed={size === n} onClick={() => onSize(n)}
                className={cn('h-8 min-w-9 px-2 rounded-lg text-xs tabular-nums', size === n ? 'bg-white shadow-sm font-semibold text-[#1d1716]' : 'text-gray-600 hover:text-[#1d1716]')}>{n}</button>
            ))}
          </div>
        </div>
        <Pager page={page} pages={pages} onPage={onPage} />
      </div>
    </div>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
  const list: (number | '…')[] = pages <= 7 ? Array.from({ length: pages }, (_, i) => i + 1)
    : page <= 4 ? [1, 2, 3, 4, 5, '…', pages]
      : page >= pages - 3 ? [1, '…', pages - 4, pages - 3, pages - 2, pages - 1, pages]
        : [1, '…', page - 1, page, page + 1, '…', pages];
  const btn = 'h-10 min-w-10 px-2 inline-flex items-center justify-center rounded-xl text-sm tabular-nums';
  return (
    <nav aria-label="Pages" className="flex items-center gap-1">
      <button type="button" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page" className={cn(btn, 'border border-[#e3d6cc] bg-white text-[#1d1716] hover:bg-background disabled:opacity-40')}><ChevronLeft className="w-4 h-4" {...ICON} /></button>
      <span className="sm:hidden px-2 text-sm text-gray-600 tabular-nums">{page} / {pages}</span>
      {list.map((n, i) => (n === '…'
        ? <span key={`gap-${i}`} className="hidden sm:inline-flex w-8 justify-center text-gray-400">…</span>
        : <button key={n} type="button" onClick={() => onPage(n)} aria-current={n === page ? 'page' : undefined}
            className={cn(btn, 'hidden sm:inline-flex', n === page ? 'bg-brand-ink text-white font-semibold' : 'text-[#1d1716] hover:bg-[#f3ece6]')}>{n}</button>))}
      <button type="button" onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Next page" className={cn(btn, 'border border-[#e3d6cc] bg-white text-[#1d1716] hover:bg-background disabled:opacity-40')}><ChevronRight className="w-4 h-4" {...ICON} /></button>
    </nav>
  );
}

// ---------------- Rider drawer ----------------
const cardCls = 'rounded-2xl border border-[#eadfd6] bg-white';
const actionCls = 'inline-flex items-center justify-center gap-2 h-11 rounded-xl border border-[#e3d6cc] bg-white text-sm font-semibold hover:bg-background';

export function RiderDrawer({ rider: r, canEdit, onEdit, onClose }: { rider: RiderRow; canEdit: boolean; onEdit: () => void; onClose: () => void }) {
  const update = useUpdateRider();
  const suspended = r.status === 'suspended';
  const tel = r.phone?.replace(/[^+\d]/g, '');

  const setStatus = () => update.mutate(
    { id: r.id, values: { status: suspended ? 'offline' : 'suspended' } },
    { onSuccess: () => toast.success(`${r.name} ${suspended ? 'reinstated' : 'suspended'}`), onError: (err) => toast.error(errorMessage(err)) },
  );

  const details = [
    { label: 'Username', value: r.username ?? '—' },
    { label: 'Email', value: r.email },
    { label: 'Phone', value: r.phone ?? '—' },
    { label: 'Branch', value: r.branchName ?? '—' },
    { label: 'Vehicle', value: VEHICLE_LABEL[r.vehicle] },
    { label: 'Plate', value: r.plateNo },
    { label: 'Added', value: new Date(r.createdAt).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) },
  ];

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full max-w-full sm:max-w-[520px] bg-[#fffdfb] border-[#eadfd6] text-[#1d1716] overflow-y-auto">
        <div className="px-4 sm:px-5 pt-5 pb-4 border-b border-[#eadfd6] shrink-0">
          <div className="flex items-start gap-3">
            <Avatar name={r.name} size="lg" dim={r.status !== 'online'} dot={STATUS[r.status].dot} />
            <div className="flex-1 min-w-0">
              <SheetTitle className="text-2xl sm:text-3xl leading-none uppercase font-normal text-[#1d1716] break-words" style={OSWALD}>{r.name}</SheetTitle>
              <SheetDescription className="mt-1.5 text-[13px] text-[#6b5f5a] break-words">{r.plateNo} · {VEHICLE_LABEL[r.vehicle]}</SheetDescription>
              <div className="mt-2"><StatusChip status={r.status} /></div>
            </div>
            <SheetClose className="w-11 h-11 rounded-lg border border-[#eadfd6] bg-white flex items-center justify-center text-[#1d1716] hover:bg-background shrink-0" aria-label="Close">
              <X className="w-5 h-5" {...ICON} />
            </SheetClose>
          </div>
          {(tel || canEdit) && (
            <div className="mt-4 flex gap-2 [&>*]:flex-1">
              {tel && (
                <>
                  <a href={`tel:${tel}`} className={actionCls}><Phone className="w-4 h-4" {...ICON} />Call</a>
                  <a href={`sms:${tel}`} className={actionCls}><MessageSquare className="w-4 h-4" {...ICON} />Text</a>
                </>
              )}
              {canEdit && (
                <button type="button" onClick={onEdit} className={actionCls}><Pencil className="w-4 h-4" {...ICON} />Edit</button>
              )}
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-4 space-y-4">
          {!r.emailVerified && (
            <p className="rounded-2xl border border-[#f1dcc4] bg-[#fdf4ea] px-4 py-3 text-sm text-[#8a5a37]">Email not verified yet. They cannot log in until they open the link we emailed them.</p>
          )}
          <dl className={cn(cardCls, 'divide-y divide-[#f0e8e2]')}>
            {details.map((d) => (
              <div key={d.label} className="flex items-baseline justify-between gap-3 px-4 py-3 text-sm">
                <dt className="text-gray-500">{d.label}</dt>
                <dd className="font-medium text-right break-all">{d.value}</dd>
              </div>
            ))}
          </dl>

          {canEdit && (
            <section className={cn(cardCls, 'p-4')}>
              <p className="font-semibold text-[#1d1716]">{suspended ? 'Rider suspended' : 'Suspend rider'}</p>
              <p className="mt-1 text-sm text-[#6b5f5a]">
                {suspended ? 'They cannot log in or get new jobs. Reinstate them to put them back on the roster (they start offline).' : 'They are logged out, cannot log in and get no new jobs until you reinstate them.'}
              </p>
              <button type="button" onClick={setStatus} disabled={update.isPending}
                className={cn('mt-3 h-11 px-4 rounded-xl border bg-white text-sm font-semibold disabled:opacity-50', suspended ? 'border-[#e3d6cc] text-[#1f6b3f] hover:bg-[#f2f8f3]' : 'border-[#e7b4b6] text-primary hover:bg-[#fdeeee]')}>
                {suspended ? 'Reinstate rider' : 'Suspend rider'}
              </button>
            </section>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
