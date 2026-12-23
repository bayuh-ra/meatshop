'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft, Banknote, Check, CheckCircle2, ChevronDown, Circle, Clock, MapPin, Navigation, Package, Phone, Snowflake,
} from 'lucide-react';
import { toast } from 'sonner';
import { MapView } from '@/components/map-view';
import { useNow } from '@/components/delivery/helpers';
import { riderErrorMessage, useDeliver, useJobAction } from '@/hooks/use-rider-app';
import { fmtTime, peso, pesoShort } from '@/lib/logic';
import { FAIL_REASONS, type ProofMethod } from '@/schema/rider-app';
import type { RiderJob } from '@/types/rider-app';
import { areaOf, deliveryWindow, itemCount, kmLabel, mapsLinks, stageOf } from './flow';
import { PhotoCapture, PinEntry, SignaturePad } from './proof-of-delivery';
import { useRider } from './rider-shell';
import { ActionBar, HEADING, Segmented, btn, card } from './ui';
import { cn } from '@/lib/utils';

// Map pins: round markers with lucide icon paths (plain HTML, no image assets).
const svg = (paths: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const ICON_STORE = svg('<path d="M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5"/><path d="M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244"/><path d="M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05"/>');
const ICON_HOME = svg('<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>');
const pin = (bg: string, icon: string) =>
  `<div style="display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:999px;background:${bg};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.3)">${icon}</div>`;

function NavButtons({ lat, lng, to, pref }: { lat: number; lng: number; to: string; pref: 'google' | 'waze' }) {
  const l = mapsLinks(lat, lng);
  const google = { key: 'google', label: 'Google Maps', href: l.google };
  const waze = { key: 'waze', label: 'Waze', href: l.waze };
  // The rider's preferred app (Profile › Preferences) comes first, in black.
  const apps = pref === 'waze' ? [waze, google] : [google, waze];
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {apps.map((a, i) => (
        <a key={a.key} href={a.href} target="_blank" rel="noreferrer" aria-label={`Navigate to ${to} with ${a.label}`} className={cn(i === 0 ? btn.dark : btn.secondary, 'px-2 text-[15px] sm:text-base')}>
          <Navigation className="h-4 w-4 shrink-0 -rotate-90 sm:h-5 sm:w-5" /> {a.label}
        </a>
      ))}
    </div>
  );
}

function Steps({ step }: { step: number }) {
  const labels = ['Pickup', 'Deliver', 'Proof'];
  return (
    <ol className="grid grid-cols-3 gap-2" aria-label="Job progress">
      {labels.map((l, i) => {
        const done = i < step;
        const cur = i === step;
        return (
          <li key={l} aria-current={cur ? 'step' : undefined}>
            <div className={cn('h-1 rounded-full', done ? 'bg-[#1f6b3f]' : cur ? 'bg-primary' : 'bg-[#e5d6c8]')} />
            <p className={cn('mt-2 flex items-center gap-1.5 text-sm', done ? 'font-medium text-[#1f6b3f]' : cur ? 'font-semibold text-brand-ink' : 'text-stone-500')}>
              {done ? <Check className="h-4 w-4" /> : cur ? <span className="h-2.5 w-2.5 rounded-full bg-brand-ink" /> : <Circle className="h-3.5 w-3.5" />}
              {l}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function CheckBox({ on }: { on: boolean }) {
  return (
    <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2', on ? 'border-[#1f6b3f] bg-[#1f6b3f] text-white' : 'border-stone-400 bg-white')}>
      {on && <Check className="h-4 w-4" />}
    </span>
  );
}

/** Collapsible "N items in this order" card (also the pickup checklist when `check` is given). */
function ItemsCard({ job, open, onToggle, check }: { job: RiderJob; open: boolean; onToggle: () => void; check?: { checked: Record<string, boolean>; set: (v: Record<string, boolean>) => void } }) {
  const items = job.items;
  return (
    <section className={cn(card, 'overflow-hidden')}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-[#f8f3ee] sm:px-5">
        <Package className="h-5 w-5 shrink-0 text-brand-ink" strokeWidth={1.75} />
        <span className="flex-1 text-[15px] font-semibold text-brand-ink sm:text-base">
          {check ? `Check ${items.length} items vs packing slip` : `${itemCount(job)} in this order`}
          {check && <span className="ml-2 text-sm font-normal text-stone-600">{items.filter((i) => check.checked[i.id]).length}/{items.length}</span>}
        </span>
        <ChevronDown className={cn('h-5 w-5 shrink-0 text-stone-600 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="divide-y divide-[#eadfd6] border-t border-[#eadfd6]">
          {items.map((it) => check ? (
            <li key={it.id}>
              <button type="button" role="checkbox" aria-checked={!!check.checked[it.id]} onClick={() => check.set({ ...check.checked, [it.id]: !check.checked[it.id] })}
                className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-[#f8f3ee] sm:px-5">
                <CheckBox on={!!check.checked[it.id]} />
                <span className="min-w-0 flex-1 text-[15px] text-brand-ink">{it.name}</span>
                <span className="shrink-0 text-sm text-stone-600">{it.detail}</span>
              </button>
            </li>
          ) : (
            <li key={it.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <span className="min-w-0 text-[15px] text-brand-ink">{it.name}</span>
              <span className="shrink-0 text-right text-[15px] text-stone-600">{it.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The active job flow: pickup → deliver → proof of delivery (and reporting a failed delivery). */
export function ActiveJob({ job }: { job: RiderJob }) {
  const { rider } = useRider();
  const act = useJobAction();
  const deliver = useDeliver();
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [method, setMethod] = useState<ProofMethod>('photo');
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [signature, setSignature] = useState<Blob | null>(null);
  const [pinCode, setPinCode] = useState('');
  const [cash, setCash] = useState('');
  const [failing, setFailing] = useState(false);
  const [failReason, setFailReason] = useState('');
  const [itemsOpen, setItemsOpen] = useState(false);
  const [checkOpen, setCheckOpen] = useState(true);
  const [bagOk, setBagOk] = useState(false);
  // "Arrived" only moves this screen on to the next step.
  const [arrivedBranch, setArrivedBranch] = useState(false);
  const [arrivedDrop, setArrivedDrop] = useState(false);
  const now = useNow(1000);

  const pickup = job.status === 'ready';
  const delivering = job.status === 'out_for_delivery';
  const step = pickup ? 0 : !arrivedDrop ? 1 : 2;
  const win = delivering ? deliveryWindow(job, now) : undefined;
  const due = job.amountDueCents / 100;
  const cashNum = Number(cash) || 0;
  const podOk = method === 'photo' ? !!photo : method === 'signature' ? !!signature : pinCode.length === 6;
  const codOk = !job.cod || cashNum >= due;
  const branch = job.branch;
  const hasDrop = job.lat !== null && job.lng !== null;
  const hasShop = branch.lat !== null && branch.lng !== null;

  const onError = (err: unknown) => toast.error(riderErrorMessage(err));

  const submitProof = () => {
    const form = new FormData();
    form.set('method', method);
    if (method === 'pin') form.set('pin', pinCode);
    if (method === 'photo' && photo) form.set('photo', photo, 'photo.jpg');
    if (method === 'signature' && signature) form.set('signature', signature, 'signature.png');
    if (job.cod) form.set('cashCollectedCents', String(job.amountDueCents));
    deliver.mutate({ id: job.id, form }, {
      onSuccess: () => toast.success(`${job.number} delivered!`, { description: `+${pesoShort(job.payCents / 100)} earned${job.cod ? ` · ${peso(due)} cash added to COD held` : ''}` }),
      onError,
    });
  };

  // ---------- Map ----------
  const markers = [
    ...(hasShop ? [{ id: 'b', lat: branch.lat!, lng: branch.lng!, label: '', html: pin('#1a1a1a', ICON_STORE), size: [40, 40] as [number, number], title: branch.name, z: 1 }] : []),
    ...(hasDrop ? [{ id: 'd', lat: job.lat!, lng: job.lng!, label: '', html: pin('#1f6b3f', ICON_HOME), size: [40, 40] as [number, number], title: job.addressLine, z: 2 }] : []),
  ];
  const mapCard = markers.length ? (
    <div className="relative isolate lg:sticky lg:top-28">
      <MapView center={[markers.at(-1)!.lat, markers.at(-1)!.lng]} zoom={14} fitToMarkers zoomPosition="bottomright" markers={markers}
        lines={hasShop && hasDrop ? [{ points: [[branch.lat!, branch.lng!], [job.lat!, job.lng!]], color: '#e10600', dashed: true, weight: 3 }] : []}
        frameClass="rounded-xl border border-[#eadfd6]" className="h-64 sm:h-80 lg:h-[calc(100dvh-15rem)] lg:min-h-[520px] lg:max-h-[720px]" />
    </div>
  ) : (
    <p className={cn(card, 'px-4 py-10 text-center text-sm text-stone-600')}>No map pin for this address.</p>
  );

  // ---------- Shared right-column pieces ----------
  const windowCard = win ? (
    <section role="status" className={cn('rounded-xl border p-4 sm:px-5', win.overdue ? 'border-red-200 bg-red-50' : 'border-[#cfdaf0] bg-[#e6ecf8]')}>
      <div className={cn('flex items-center justify-between gap-2 text-base font-semibold sm:text-[17px]', win.overdue ? 'text-red-800' : 'text-[#2c4f9e]')}>
        <span className="flex items-center gap-2"><Clock className="h-5 w-5" /> Deliver by {fmtTime(win.due)}</span>
        <span>{win.overdue ? `${-win.minsLeft} min late` : `${win.minsLeft} min left`}</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/80">
        <div className={cn('h-full rounded-full', win.overdue ? 'bg-red-600' : 'bg-[#2c4f9e]')} style={{ width: `${win.overdue ? 100 : win.left * 100}%` }} />
      </div>
      {job.coldChain && <p className="mt-2.5 flex items-center gap-1.5 text-sm text-stone-700"><Snowflake className="h-4 w-4 text-[#2c4f9e]" /> Cold chain · deliver within {win.mins} min of pickup</p>}
    </section>
  ) : null;

  const codBox = job.cod ? (
    <p className="flex items-center gap-2.5 rounded-lg bg-[#fbf0e3] px-4 py-3 text-base font-semibold text-[#8a4b1c] sm:text-[17px]">
      <Banknote className="h-5 w-5 shrink-0" /> Collect {peso(due)} cash
    </p>
  ) : null;

  const customerCard = (withNav: boolean) => (
    <section className={cn(card, 'space-y-3 p-4 sm:p-5')}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold text-brand-ink sm:text-xl">{job.customerName}</p>
          <p className="text-[15px] text-brand-ink">{job.addressLine}</p>
          {job.landmark && <p className="mt-1 text-sm text-stone-600">Landmark: {job.landmark}</p>}
        </div>
        <a href={`tel:${job.customerPhone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${job.customerName}`}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#e3efe6] text-[#1f6b3f] hover:bg-[#d3e6d9] sm:h-14 sm:w-14"><Phone className="h-5 w-5" /></a>
      </div>
      {codBox}
      {withNav && hasDrop && <NavButtons lat={job.lat!} lng={job.lng!} to={job.customerName} pref={rider.navApp} />}
    </section>
  );

  const reportLink = (
    <button type="button" onClick={() => setFailing(true)} className="min-h-11 w-full text-center text-[15px] font-semibold text-primary hover:underline">
      Can’t complete this? Report a problem
    </button>
  );

  // ---------- Right column: details and the main action ----------
  let detail: React.ReactNode;
  let action: React.ReactNode;
  let hint: string | undefined;

  if (failing && delivering) {
    detail = (
      <section className={cn(card, 'space-y-3 p-4 sm:p-5')}>
        <p className="text-lg font-semibold text-brand-ink">Report a problem</p>
        <div className="space-y-2" role="radiogroup" aria-label="Reason">
          {FAIL_REASONS.map((x) => (
            <button type="button" role="radio" aria-checked={failReason === x} key={x} onClick={() => setFailReason(x)}
              className={cn('min-h-12 w-full rounded-lg border px-3 py-2.5 text-left text-[15px]', failReason === x ? 'border-primary bg-red-50 font-semibold text-primary-hover' : 'border-[#eadfd6] bg-white')}>{x}</button>
          ))}
        </div>
      </section>
    );
    action = (
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2.5">
        <button type="button" className={btn.secondary} onClick={() => setFailing(false)}>Back</button>
        <button type="button" className={btn.danger} disabled={!failReason || act.isPending} onClick={() => {
          act.mutate({ id: job.id, action: 'fail', body: { reason: failReason } }, {
            onSuccess: () => toast.error(`${job.number} marked as failed`, { description: 'Dispatch can see your reason.' }),
            onError,
          });
        }}>Submit report</button>
      </div>
    );
    hint = failReason ? undefined : 'Choose a reason';
  } else if (pickup) {
    const allChecked = job.items.every((i) => checked[i.id]);
    const canConfirm = allChecked && (!job.coldChain || bagOk);
    detail = (
      <>
        <section className="rounded-xl border border-[#cfdaf0] bg-[#e6ecf8] p-4 sm:px-5">
          <p className="flex items-center gap-2 text-base font-semibold text-[#2c4f9e] sm:text-[17px]"><Snowflake className="h-5 w-5" /> Deliver within {job.maxDeliveryMins} min of pickup</p>
          <p className="mt-1 text-sm text-stone-700">The delivery timer starts when you confirm pickup.</p>
        </section>
        <section className={cn(card, 'space-y-3 p-4 sm:p-5')}>
          <div>
            <p className="text-lg font-semibold text-brand-ink sm:text-xl">Pick up at {branch.name}</p>
            {branch.address && <p className="text-[15px] text-brand-ink">{branch.address}</p>}
          </div>
          <p className="rounded-lg bg-[#f8f3ee] px-4 py-3 text-sm text-stone-700">
            Then deliver to <b className="text-brand-ink">{job.customerName}</b> · {areaOf(job)} · {kmLabel(job.km)}
          </p>
          {codBox}
          {!arrivedBranch && hasShop && <NavButtons lat={branch.lat!} lng={branch.lng!} to={branch.name} pref={rider.navApp} />}
        </section>
        {arrivedBranch ? (
          <>
            <ItemsCard job={job} open={checkOpen} onToggle={() => setCheckOpen((v) => !v)} check={{ checked, set: setChecked }} />
            <button type="button" className="min-h-11 px-1 text-sm font-semibold text-primary hover:underline" onClick={() => setChecked(Object.fromEntries(job.items.map((i) => [i.id, true])))}>Check all</button>
            {job.coldChain && (
              <button type="button" role="checkbox" aria-checked={bagOk} onClick={() => setBagOk((v) => !v)}
                className={cn(card, 'flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left sm:px-5')}>
                <CheckBox on={bagOk} />
                <span className="text-[15px] font-medium text-brand-ink">Insulated bag with ice packs received</span>
              </button>
            )}
          </>
        ) : (
          <ItemsCard job={job} open={itemsOpen} onToggle={() => setItemsOpen((v) => !v)} />
        )}
      </>
    );
    if (!arrivedBranch) {
      action = (
        <button type="button" className={cn(btn.primary, 'min-h-14 w-full text-lg')} onClick={() => setArrivedBranch(true)}>
          <MapPin className="h-5 w-5" /> Arrived at shop
        </button>
      );
    } else {
      action = (
        <button type="button" className={cn(btn.primary, 'min-h-14 w-full text-lg')} disabled={!canConfirm || act.isPending} onClick={() => {
          act.mutate({ id: job.id, action: 'pickup' }, {
            onSuccess: () => toast.success('Picked up', { description: `Deliver within ${job.maxDeliveryMins} min.` }),
            onError,
          });
        }}><Package className="h-5 w-5" /> Picked up — bag checked</button>
      );
      hint = canConfirm ? undefined : !allChecked ? 'Tick every item to confirm pickup' : 'Confirm you received the insulated bag';
    }
  } else if (!arrivedDrop) {
    detail = (
      <>
        {windowCard}
        {customerCard(true)}
        <ItemsCard job={job} open={itemsOpen} onToggle={() => setItemsOpen((v) => !v)} />
        {reportLink}
      </>
    );
    action = (
      <button type="button" className={cn(btn.primary, 'min-h-14 w-full text-lg')} onClick={() => setArrivedDrop(true)}>
        <MapPin className="h-5 w-5" /> Arrived at customer
      </button>
    );
  } else {
    // Proof of delivery
    detail = (
      <>
        {windowCard}
        {customerCard(false)}
        <section className={cn(card, 'space-y-3 p-4 sm:p-5')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-lg font-semibold text-brand-ink">Proof of delivery</p>
            <Segmented label="Proof of delivery" value={method} onChange={(v) => { setMethod(v); setSignature(null); }}
              options={[{ value: 'photo', label: 'Photo' }, { value: 'pin', label: 'PIN' }, { value: 'signature', label: 'Signature' }]} />
          </div>
          {method === 'photo' && <PhotoCapture value={photo} onChange={setPhoto} />}
          {method === 'pin' && <PinEntry value={pinCode} onChange={setPinCode} />}
          {method === 'signature' && <SignaturePad onChange={setSignature} />}
        </section>
        {job.cod && (
          <section className="space-y-3 rounded-xl border border-[#f0dcc4] bg-[#fbf0e3] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-[#8a4b1c]">
              <span className="flex items-center gap-2 font-semibold"><Banknote className="h-5 w-5" /> Collect cash</span>
              <b className="text-xl" style={HEADING}>{peso(due)}</b>
            </div>
            <label className="block text-sm text-stone-700">Cash received
              <input inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value.replace(/[^\d.]/g, ''))} placeholder="0.00"
                className="mt-1 h-12 w-full rounded-lg border border-[#e0c9ad] bg-white px-3 text-lg font-semibold outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
            </label>
            <div className="flex gap-2">
              {[due, Math.ceil(due / 100) * 100, Math.ceil(due / 500) * 500, Math.ceil(due / 1000) * 1000].filter((v, i, a) => a.indexOf(v) === i).slice(0, 3).map((v) => (
                <button type="button" key={v} onClick={() => setCash(String(v))} className="min-h-11 flex-1 rounded-lg border border-[#e0c9ad] bg-white text-sm font-semibold hover:border-primary">{v === due ? 'Exact' : pesoShort(v)}</button>
              ))}
            </div>
            <div className="flex justify-between text-sm"><span className="text-stone-700">Change to give</span><b className={cashNum >= due ? 'text-[#1f6b3f]' : 'text-stone-400'}>{cashNum >= due ? peso(cashNum - due) : '—'}</b></div>
          </section>
        )}
        {reportLink}
      </>
    );
    action = (
      <button type="button" className={cn(btn.primary, 'min-h-14 w-full text-lg')} disabled={!podOk || !codOk || deliver.isPending} onClick={submitProof}>
        <CheckCircle2 className="h-5 w-5" /> {deliver.isPending ? 'Saving…' : job.cod ? 'Cash collected · Mark delivered' : 'Mark as delivered'}
      </button>
    );
    hint = !podOk ? 'Complete proof of delivery' : !codOk ? 'Enter the cash you received' : undefined;
  }

  return (
    <div className="pb-[calc(7rem+env(safe-area-inset-bottom))] lg:pb-0">
      {/* Job header */}
      <div className="flex items-center gap-3 sm:gap-4">
        <Link href="/rider" aria-label="Back to jobs" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#eadfd6] bg-[#fffdfb] text-brand-ink hover:bg-white sm:h-14 sm:w-14"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-bold uppercase tracking-[0.08em] text-primary sm:text-sm">{job.number} · {stageOf(job)}</p>
          <h1 className="truncate text-[28px] font-bold uppercase leading-tight text-brand-ink sm:text-4xl" style={HEADING}>{job.customerName}</h1>
        </div>
        <span className="shrink-0 rounded-full bg-[#e3efe6] px-3 py-1.5 text-sm font-bold text-[#1f6b3f] sm:text-base">+{pesoShort(job.payCents / 100)}</span>
      </div>

      <div className="mt-5"><Steps step={step} /></div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:items-start">
        {mapCard}
        <div className="space-y-4">
          {detail}
          <ActionBar hint={hint}>{action}</ActionBar>
        </div>
      </div>
    </div>
  );
}
