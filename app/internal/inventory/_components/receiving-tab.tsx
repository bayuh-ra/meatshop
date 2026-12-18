'use client';

// Receiving: deliveries waiting for approval on top, then every delivery in one table. A delivery over the
// approval limit adds its stock only once someone with Inventory → Approve says yes.

import { useState } from 'react';
import Link from 'next/link';
import { Truck } from 'lucide-react';
import type { ReceivingRow } from '@/types/inventory';
import { useReceivings } from '@/hooks/use-inventory';
import { Button } from '@/components/ui/button';
import { apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { AwaitingCards } from './awaiting-cards';
import { ApproveDialog, RejectDialog } from './receiving-decision-dialogs';
import { ReceivingHistory } from './receiving-history';
import { ReceivingSheet } from './receiving-sheet';

type Props = { branchId: string; branchName: string; canCreate: boolean; canApprove: boolean; today: string };

export function ReceivingTab({ branchId, branchName, canCreate, canApprove, today }: Props) {
  const { data, isFetching, error } = useReceivings(branchId);
  const [viewing, setViewing] = useState<ReceivingRow | null>(null);
  const [approving, setApproving] = useState<ReceivingRow | null>(null);
  const [rejecting, setRejecting] = useState<ReceivingRow | null>(null);

  if (error)
    return (
      <p role="alert" className="rounded-xl border border-border bg-card p-5 text-sm text-destructive">
        {apiMessage(error)}
      </p>
    );

  return (
    <section aria-label="Receiving" className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">
          Supplier deliveries straight into stock. Each product received becomes a lot with its own expiry date.
        </p>
        {canCreate && (
          <Button asChild size="lg" className="h-11 max-sm:w-full">
            <Link href={`/internal/inventory/receive?branch=${encodeURIComponent(branchId)}`}>
              <Truck /> Receive delivery
            </Link>
          </Button>
        )}
      </div>

      <AwaitingCards
        rows={data?.awaiting ?? []}
        limitCents={data?.limitCents ?? 0}
        canApprove={canApprove}
        onView={setViewing}
        onApprove={setApproving}
        onReject={setRejecting}
      />

      <ReceivingHistory rows={data?.receivings ?? []} branchName={branchName} isLoading={isFetching && !data} onView={setViewing} />

      <ReceivingSheet
        row={viewing}
        today={today}
        canApprove={canApprove}
        onClose={() => setViewing(null)}
        onApprove={setApproving}
        onReject={setRejecting}
      />
      <ApproveDialog row={approving} today={today} onClose={() => setApproving(null)} />
      <RejectDialog row={rejecting} onClose={() => setRejecting(null)} />
    </section>
  );
}
