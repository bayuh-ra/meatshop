'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertOctagon, ArrowRight, CheckCircle2, Info } from 'lucide-react';
import { riderErrorMessage, useRiderJob } from '@/hooks/use-rider-app';
import { pesoShort } from '@/lib/logic';
import { useRider } from './rider-shell';
import { ActiveJob } from './active-job';
import { HEADING, btn, card } from './ui';
import { cn } from '@/lib/utils';

function Notice({ icon, tone, title, body, nextId }: { icon: React.ReactNode; tone: 'ok' | 'info'; title: string; body: string; nextId?: string }) {
  return (
    <div className={cn(card, 'mx-auto max-w-lg p-6 text-center')}>
      <div className={cn('mx-auto flex h-16 w-16 items-center justify-center rounded-full', tone === 'ok' ? 'bg-[#e3efe6] text-[#1f6b3f]' : 'bg-[#efe7df] text-stone-600')}>{icon}</div>
      <h1 className="mt-3 text-3xl font-bold uppercase text-brand-ink" style={HEADING}>{title}</h1>
      <p className="mt-1 text-sm text-stone-600">{body}</p>
      <div className="mt-5 grid gap-2">
        {nextId && <Link href={`/rider/jobs/${nextId}`} className={btn.primary}>Next job <ArrowRight className="h-5 w-5" /></Link>}
        <Link href="/rider" className={nextId ? btn.secondary : btn.primary}>Back to jobs</Link>
      </div>
    </div>
  );
}

/** /rider/jobs/[orderId] — the active job, or a clear message when it is finished or not yours. */
export function RiderJobPage({ orderId }: { orderId: string }) {
  const { active } = useRider();
  const { data: job, isPending, error } = useRiderJob(orderId);
  const nextId = active.find((x) => x.id !== orderId && x.status !== 'failed_delivery')?.id;

  const orderNumber = job?.number;
  useEffect(() => {
    if (orderNumber) document.title = `${orderNumber} · Current job – Rider | Jovanne’s Meat Shop`;
  }, [orderNumber]);

  if (isPending) return <p className="py-10 text-center text-sm text-stone-600">Loading job…</p>;
  // A refresh that fails keeps showing the job; a job that is no longer yours does not.
  if (!job || (error && (error as { status?: number }).status === 404)) {
    return <Notice tone="info" icon={<Info className="h-8 w-8" />} title="Job not available" body={(error as { status?: number })?.status === 404 ? 'This job isn’t assigned to you. It may have been re-assigned by dispatch.' : riderErrorMessage(error)} nextId={nextId} />;
  }
  if (job.status === 'delivered') {
    return <Notice tone="ok" icon={<CheckCircle2 className="h-8 w-8" />} title={`${job.number} delivered`} body={`Great work! +${pesoShort(job.payCents / 100)} added to today’s earnings.`} nextId={nextId} />;
  }
  if (job.status === 'failed_delivery') {
    return <Notice tone="info" icon={<AlertOctagon className="h-8 w-8" />} title="Delivery failed" body={`${job.failReason ?? 'Reported'}. Bring the items back to ${job.branch.name}; the branch will take it from here.`} nextId={nextId} />;
  }
  if (job.status === 'ready' && !job.accepted) {
    return <Notice tone="info" icon={<Info className="h-8 w-8" />} title="Job offer" body={`Accept ${job.number} from the job offer on the Jobs page first.`} />;
  }
  if (job.status !== 'ready' && job.status !== 'out_for_delivery') {
    return <Notice tone="info" icon={<Info className="h-8 w-8" />} title="Job no longer active" body={`${job.number} is no longer out for delivery.`} nextId={nextId} />;
  }
  return <ActiveJob key={job.id} job={job} />;
}
