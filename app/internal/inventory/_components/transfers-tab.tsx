'use client';

// Transfers in and out of one branch (newest first): "Send stock", "Request stock", and per row Dispatch / Decline
// (this branch sends, while requested) or Receive (this branch receives, once dispatched).

import { useState } from 'react';
import { ArrowDownToLine, Send } from 'lucide-react';
import { toast } from 'sonner';
import type { TransferAction, TransferRow } from '@/types/inventory';
import { TRANSFER_STATUS_LABEL } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { useTransferAction, useTransfers } from '@/hooks/use-inventory';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { TransferDialog, type TransferMode } from './transfer-dialog';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const STATUS_CLASS: Record<TransferRow['status'], string> = {
  requested: 'bg-amber-100 text-amber-900',
  dispatched: 'bg-sky-100 text-sky-900',
  received: 'bg-emerald-100 text-emerald-900',
  cancelled: 'bg-muted text-muted-foreground',
};

const ACTION: Record<TransferAction, { label: string; title: string; text: (t: TransferRow) => string; busy: string; destructive?: boolean }> = {
  dispatch: {
    label: 'Dispatch',
    title: 'Dispatch this transfer?',
    text: (t) => `Stock leaves ${t.fromBranch.name} now, earliest expiry first, and goes to ${t.toBranch.name}. A dispatched transfer can't be cancelled.`,
    busy: 'Dispatching…',
  },
  decline: {
    label: 'Decline',
    title: 'Decline this request?',
    text: (t) => `${t.toBranch.name} will see the request as declined. No stock moves.`,
    busy: 'Declining…',
    destructive: true,
  },
  receive: {
    label: 'Receive',
    title: 'Receive this transfer?',
    text: (t) => `Confirm everything from ${t.fromBranch.name} arrived. It is added to ${t.toBranch.name} with the same expiry dates.`,
    busy: 'Receiving…',
  },
};

/** The actions this branch may take on a transfer now. */
function actionsFor(t: TransferRow, branchId: string): TransferAction[] {
  if (t.status === 'requested' && t.fromBranch.id === branchId) return ['dispatch', 'decline'];
  if (t.status === 'dispatched' && t.toBranch.id === branchId) return ['receive'];
  return [];
}

function byLine(t: TransferRow): string | null {
  if (t.status === 'received') return t.receivedByName;
  if (t.status === 'cancelled') return t.cancelledByName;
  if (t.status === 'dispatched') return t.dispatchedByName;
  return t.requestedByName;
}

type Props = { branchId: string; canCreate: boolean; canUpdate: boolean };

export function TransfersTab({ branchId, canCreate, canUpdate }: Props) {
  const { data, isFetching, error } = useTransfers(branchId);
  const [mode, setMode] = useState<TransferMode | null>(null);
  const [pending, setPending] = useState<{ transfer: TransferRow; action: TransferAction } | null>(null);
  const act = useTransferAction();
  const transfers = data?.transfers ?? [];

  function confirm() {
    if (!pending) return;
    const { transfer, action } = pending;
    act.mutate(
      { id: transfer.id, action },
      {
        onSuccess: () => {
          toast.success(`${transfer.number} ${action === 'dispatch' ? 'dispatched' : action === 'decline' ? 'declined' : 'received'}`);
          setPending(null);
        },
        onError: (err) => toast.error(apiMessage(err)),
      },
    );
  }

  return (
    <section className="min-w-0 rounded-xl border border-border bg-card shadow-sm" aria-label="Transfers">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
        <p className="text-sm text-muted-foreground">Stock moved between branches. Arriving stock keeps its expiry dates.</p>
        {canCreate && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setMode('request')}>
              <ArrowDownToLine /> Request stock
            </Button>
            <Button onClick={() => setMode('send')}>
              <Send /> Send stock
            </Button>
          </div>
        )}
      </div>

      {error ? (
        <p role="alert" className="p-5 text-sm text-destructive">
          {apiMessage(error)}
        </p>
      ) : transfers.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">{isFetching ? 'Loading…' : 'No transfers in or out of this branch yet.'}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Number</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Direction</TableHead>
              <TableHead>Products</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>By</TableHead>
              <TableHead className="pr-4 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transfers.map((t) => {
              const out = t.fromBranch.id === branchId;
              const actions = canUpdate ? actionsFor(t, branchId) : [];
              return (
                <TableRow key={t.id}>
                  <TableCell className="pl-4 font-medium whitespace-nowrap">{t.number}</TableCell>
                  <TableCell className="text-sm whitespace-nowrap text-muted-foreground">{when(t.createdAt)}</TableCell>
                  <TableCell className="text-sm">{out ? `To ${t.toBranch.name}` : `From ${t.fromBranch.name}`}</TableCell>
                  <TableCell className="text-sm">
                    <ul>
                      {t.lines.map((l) => (
                        <li key={l.productId}>
                          {l.name} · {formatQty(l.unit, l.quantity)}
                        </li>
                      ))}
                    </ul>
                    {t.note && <p className="text-xs text-muted-foreground">{t.note}</p>}
                  </TableCell>
                  <TableCell>
                    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', STATUS_CLASS[t.status])}>{TRANSFER_STATUS_LABEL[t.status]}</span>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{byLine(t) ?? '—'}</TableCell>
                  <TableCell className="pr-4 text-right">
                    <div className="flex justify-end gap-2">
                      {actions.map((a) => (
                        <Button
                          key={a}
                          size="sm"
                          variant={a === 'decline' ? 'outline' : 'default'}
                          className={a === 'decline' ? 'text-destructive' : undefined}
                          aria-label={`${ACTION[a].label} ${t.number}`}
                          onClick={() => setPending({ transfer: t, action: a })}
                        >
                          {ACTION[a].label}
                        </Button>
                      ))}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <TransferDialog mode={mode} branchId={branchId} branches={data?.branches ?? []} onClose={() => setMode(null)} />

      <Dialog open={pending !== null} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent className="sm:max-w-md">
          {pending && (
            <>
              <DialogHeader>
                <DialogTitle>{ACTION[pending.action].title}</DialogTitle>
                <DialogDescription>
                  {pending.transfer.number}: {ACTION[pending.action].text(pending.transfer)}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setPending(null)}>
                  Cancel
                </Button>
                <LoadingButton
                  variant={ACTION[pending.action].destructive ? 'destructive' : 'default'}
                  isLoading={act.isPending}
                  loadingText={ACTION[pending.action].busy}
                  onClick={confirm}
                >
                  {ACTION[pending.action].label}
                </LoadingButton>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
