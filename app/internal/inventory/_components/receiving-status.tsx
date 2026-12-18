import { RECEIVING_STATUS_LABEL, type ReceivingStatus } from '@/types/inventory';
import { cn } from '@/lib/utils';

const TONE: Record<ReceivingStatus, string> = {
  posted: 'bg-emerald-100 text-emerald-800',
  awaiting_approval: 'bg-amber-100 text-amber-900',
  rejected: 'bg-red-100 text-red-800',
};

/** Posted (green), Awaiting approval (amber) or Rejected (red). */
export function ReceivingStatusPill({ status, className }: { status: ReceivingStatus; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap',
        TONE[status],
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {RECEIVING_STATUS_LABEL[status]}
    </span>
  );
}
