'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Banknote, BellRing, Bike, Clock, Power, Snowflake } from 'lucide-react';
import { toast } from 'sonner';
import { useNow } from '@/components/delivery/helpers';
import { riderErrorMessage, useJobAction, useRiderEarnings } from '@/hooks/use-rider-app';
import { fmtTime, pesoShort } from '@/lib/logic';
import type { RiderJob } from '@/types/rider-app';
import { areaOf, deliveryWindow, itemCount, kmLabel, stageOf } from './flow';
import { useRider } from './rider-shell';
import { HEADING, PayPill, SectionTitle, btn, card } from './ui';
import { cn } from '@/lib/utils';

const itemsLine = (job: RiderJob) => `${itemCount(job)} · ${job.items.map((i) => i.name).join(', ')}`;

/** Dispatch has assigned this job to the rider; it waits for Accept / Decline. */
function OfferCard({ job }: { job: RiderJob }) {
  const router = useRouter();
  const act = useJobAction();
  const answer = (action: 'accept' | 'decline') => act.mutate({ id: job.id, action }, {
    onSuccess: () => {
      if (action === 'decline') { toast('Offer declined', { description: 'Sent back to dispatch.' }); return; }
      toast.success(`Accepted ${job.number}`, { description: 'Head to the shop for pickup.' });
      router.push(`/rider/jobs/${job.id}`);
    },
    onError: (err) => toast.error(riderErrorMessage(err)),
  });

  return (
    <section aria-label={`Job offer ${job.number}`} className="overflow-hidden rounded-xl border-2 border-brand-ink bg-[#fffdfb]">
      <div className="flex items-center gap-2.5 bg-brand-ink px-4 py-3 text-white sm:px-5">
        <BellRing className="h-5 w-5 shrink-0 fill-[#ff5a5f] text-[#ff5a5f]" />
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold sm:text-[17px]">New job offer from dispatch</h2>
      </div>
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xl font-semibold text-brand-ink sm:text-[22px]">{areaOf(job)}</p>
            <p className="mt-0.5 text-sm text-stone-600 sm:text-[15px]">{job.number} · {kmLabel(job.km)}</p>
          </div>
          <p className="shrink-0 text-4xl font-bold leading-none text-[#1f6b3f] sm:text-[44px]" style={HEADING}>+{pesoShort(job.payCents / 100)}</p>
        </div>
        <p className="mt-3 line-clamp-2 text-sm text-brand-ink sm:text-[15px]">{itemsLine(job)}</p>
        <div className="mt-3"><PayPill cod={job.cod} amount={pesoShort(job.amountDueCents / 100)} /></div>
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2.5">
          <button type="button" className={btn.secondary} disabled={act.isPending} onClick={() => answer('decline')}>Decline</button>
          <button type="button" className={btn.primary} disabled={act.isPending} onClick={() => answer('accept')}>Accept · {pesoShort(job.payCents / 100)}</button>
        </div>
      </div>
    </section>
  );
}

function CurrentJobCard({ job, now }: { job: RiderJob; now: number }) {
  const win = job.status === 'out_for_delivery' ? deliveryWindow(job, now) : undefined;
  const failed = job.status === 'failed_delivery';
  return (
    <article className={cn(card, 'overflow-hidden')}>
      <div className="flex items-center justify-between gap-2 bg-brand-ink px-4 py-3 text-white sm:px-5">
        <span className="text-sm font-bold uppercase tracking-[0.08em]">{stageOf(job)}</span>
        <span className="text-sm font-bold">{job.number}</span>
      </div>
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 truncate text-xl font-semibold text-brand-ink">{job.customerName}</p>
          <p className="shrink-0 text-base font-bold text-[#1f6b3f]">+{pesoShort(job.payCents / 100)}</p>
        </div>
        <p className="mt-0.5 text-sm text-stone-600 sm:text-[15px]">To {areaOf(job)} · {kmLabel(job.km)} · {itemCount(job)}</p>

        {failed ? (
          <p className="mt-4 text-sm font-semibold text-red-700">{job.failReason ?? 'Reported'} · bring the items back to {job.branch.name}</p>
        ) : win ? (
          <div className="mt-4">
            <div className={cn('flex items-center justify-between gap-2 text-sm font-semibold sm:text-[15px]', win.overdue ? 'text-red-700' : 'text-[#2c4f9e]')}>
              <span className="flex items-center gap-1.5"><Clock className="h-4 w-4" /> Deliver by {fmtTime(win.due)}</span>
              <span>{win.overdue ? `${-win.minsLeft} min late` : `${win.minsLeft} min left`}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#eadfd6]">
              <div className={cn('h-full rounded-full', win.overdue ? 'bg-red-600' : 'bg-[#2c4f9e]')} style={{ width: `${win.overdue ? 100 : win.left * 100}%` }} />
            </div>
          </div>
        ) : (
          <p className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-[#2c4f9e]">
            <Snowflake className="h-4 w-4" /> Pick up at {job.branch.name} · deliver within {job.maxDeliveryMins} min of pickup
          </p>
        )}

        {failed ? null : job.cod
          ? <p className="mt-4 flex items-center gap-2 rounded-lg bg-[#fbf0e3] px-3 py-2.5 text-sm font-semibold text-[#8a4b1c] sm:text-[15px]"><Banknote className="h-4 w-4 shrink-0" /> Collect {pesoShort(job.amountDueCents / 100)} cash</p>
          : <p className="mt-4 flex items-center gap-2 rounded-lg bg-[#e3efe6] px-3 py-2.5 text-sm font-semibold text-[#1f6b3f] sm:text-[15px]"><Banknote className="h-4 w-4 shrink-0" /> Prepaid · no cash to collect</p>}

        <Link href={`/rider/jobs/${job.id}`} className={cn(btn.primary, 'mt-4 w-full text-[17px]')}>
          {failed ? 'View details' : job.status === 'ready' ? 'Continue to pickup' : 'Continue delivery'} <ArrowRight className="h-5 w-5" />
        </Link>
      </div>
    </article>
  );
}

export function RiderHome() {
  const { rider: r, online, active, offers, loading, failed, toggleOnline } = useRider();
  const earnings = useRiderEarnings().data;
  const now = useNow(30_000);
  const today = new Date(now).toDateString();
  const todayCents = (earnings?.trips ?? []).filter((t) => new Date(t.deliveredAt).toDateString() === today).reduce((sum, t) => sum + t.payCents, 0);
  const tiles = [
    { label: 'Jobs', value: String(active.filter((j) => j.status !== 'failed_delivery').length) },
    { label: 'Today', value: earnings ? pesoShort(todayCents / 100) : '—' },
    { label: 'COD held', value: earnings ? pesoShort(earnings.codHeldCents / 100) : '—' },
  ];

  return (
    <div className="space-y-5">
      <h1 className="sr-only">Jobs</h1>

      <section aria-label="Today" className={cn(card, 'grid grid-cols-3 divide-x divide-[#eadfd6]')}>
        {tiles.map((t) => (
          <div key={t.label} className="min-w-0 px-3 py-3 sm:px-5 sm:py-4">
            <p className="text-xs text-stone-600 sm:text-sm">{t.label}</p>
            <p className="mt-0.5 truncate text-2xl font-bold text-brand-ink sm:text-[32px]" style={HEADING}>{t.value}</p>
          </div>
        ))}
      </section>

      {failed && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Could not load your jobs. Check your connection; we will keep trying.</p>}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        <div className="space-y-5">
          {offers.map((job) => <OfferCard key={job.id} job={job} />)}
          {!online && (
            <section className={cn(card, 'px-4 py-8 text-center')}>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#efe7df]"><Bike className="h-7 w-7 text-stone-600" strokeWidth={1.5} /></div>
              <p className="mt-3 text-xl font-bold uppercase text-brand-ink" style={HEADING}>You’re offline</p>
              <p className="mt-1 text-sm text-stone-600">Go online so dispatch at {r.branchName ?? 'your branch'} can send you jobs.</p>
              <button type="button" className={cn(btn.primary, 'mt-4 w-full sm:w-auto sm:px-8')} onClick={toggleOnline}>
                <Power className="h-5 w-5" /> Go online
              </button>
            </section>
          )}
        </div>

        <section aria-labelledby="current-jobs" className="space-y-3">
          <SectionTitle><span id="current-jobs">Current jobs</span></SectionTitle>
          {active.length === 0 ? (
            <p className={cn(card, 'px-4 py-6 text-center text-sm text-stone-600')}>
              {loading ? 'Loading your jobs…' : `No current jobs. ${online ? 'New offers from dispatch show up here.' : 'Go online to start taking jobs.'}`}
            </p>
          ) : (
            <div className="space-y-4">{active.map((job) => <CurrentJobCard key={job.id} job={job} now={now} />)}</div>
          )}
        </section>
      </div>
    </div>
  );
}
