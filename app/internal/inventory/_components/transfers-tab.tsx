'use client';

// Transfers in and out of one branch: what needs an answer from this branch first, then every transfer with its progress.

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDownToLine, ArrowRight, Printer, Send, Warehouse } from 'lucide-react';
import { toast } from 'sonner';
import type { TransferAction, TransferRow } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { useTransferAction, useTransfers } from '@/hooks/use-inventory';
import { useConfirm } from '@/components/providers/confirm-provider';
import { FilterChips } from '@/components/filter-chips';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { manilaDateTime } from '@/lib/manila-date';
import { cn } from '@/lib/utils';
import { CARD, apiMessage } from '@/app/internal/catalog/_components/form-styles';

const HEADING = 'font-display! text-2xl font-bold text-brand-ink uppercase';

const ACTION: Record<TransferAction, { label: string; title: string; text: (t: TransferRow) => string; busy: string; done: string }> = {
  dispatch: {
    label: 'Send it',
    title: 'Send this stock?',
    text: (t) => `Stock leaves ${t.fromBranch.name} now, earliest expiry first, and goes to ${t.toBranch.name}. This can't be cancelled.`,
    busy: 'Sending…',
    done: 'sent',
  },
  decline: {
    label: 'Decline',
    title: 'Decline this request?',
    text: (t) => `${t.toBranch.name} will see the request as declined. No stock moves.`,
    busy: 'Declining…',
    done: 'declined',
  },
  cancel: {
    label: 'Cancel request',
    title: 'Cancel this request?',
    text: (t) => `${t.fromBranch.name} is no longer asked for this stock. No stock moves.`,
    busy: 'Cancelling…',
    done: 'cancelled',
  },
  receive: {
    label: 'Receive',
    title: 'Did everything arrive?',
    text: (t) => `Everything from ${t.fromBranch.name} is added to ${t.toBranch.name} with the same expiry dates.`,
    busy: 'Receiving…',
    done: 'received',
  },
};

const isFromLocation = (t: TransferRow) => t.fromBranch.type === 'storage';

/** The actions this branch may take on a transfer now. A location can't act: the requesting branch receives or cancels. */
function actionsFor(t: TransferRow, branchId: string): TransferAction[] {
  if (isFromLocation(t)) return t.status === 'requested' && t.toBranch.id === branchId ? ['cancel'] : [];
  if (t.status === 'requested' && t.fromBranch.id === branchId) return ['dispatch', 'decline'];
  if (t.status === 'dispatched' && t.toBranch.id === branchId) return ['receive'];
  return [];
}

type Show = 'all' | 'in' | 'out';
type Props = { branchId: string; canCreate: boolean; canUpdate: boolean };

export function TransfersTab({ branchId, canCreate, canUpdate }: Props) {
  const { data, isFetching, error } = useTransfers(branchId);
  const [show, setShow] = useState<Show>('all');
  const confirm = useConfirm();
  const act = useTransferAction();
  const transfers = data?.transfers ?? [];
  const waiting = canUpdate ? transfers.filter((t) => actionsFor(t, branchId).length) : [];
  const isOut = (t: TransferRow) => t.fromBranch.id === branchId;
  const shown = transfers.filter((t) => show === 'all' || (show === 'out') === isOut(t));
  const formHref = (mode: 'send' | 'request') => `/internal/inventory/transfer?mode=${mode}&branch=${encodeURIComponent(branchId)}`;

  async function handleAction(t: TransferRow, action: TransferAction) {
    const { title, text, label, done } = ACTION[action];
    if (!(await confirm({ title, description: `${t.number}: ${text(t)}`, confirmLabel: label, destructive: action === 'decline' }))) return;
    act.mutate(
      { id: t.id, action },
      { onSuccess: () => toast.success(`${t.number} ${done}`), onError: (err) => toast.error(apiMessage(err)) },
    );
  }

  return (
    <section className="min-w-0 space-y-6" aria-label="Transfers">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Stock moved between branches keeps its expiry dates.</p>
        {canCreate && (
          <div className="flex gap-2.5 max-sm:w-full">
            <Button asChild variant="outline" className="h-11 max-sm:flex-1">
              <Link href={formHref('request')}>
                <ArrowDownToLine /> Request stock
              </Link>
            </Button>
            <Button asChild className="h-11 max-sm:flex-1">
              <Link href={formHref('send')}>
                <Send /> Send stock
              </Link>
            </Button>
          </div>
        )}
      </div>

      {waiting.length > 0 && (
        <section aria-label="Waiting for you">
          <h2 className={cn(HEADING, 'mb-3 flex items-center gap-2.5')}>
            Waiting for you
            <span className="min-w-7 rounded-full bg-primary px-2 text-center font-sans text-sm leading-7 text-white">
              {waiting.length}
            </span>
          </h2>
          <ul className="grid gap-4 lg:grid-cols-2">
            {waiting.map((t) => (
              <WaitingCard
                key={t.id}
                transfer={t}
                actions={actionsFor(t, branchId)}
                busy={act.isPending ? act.variables : undefined}
                onAction={(a) => void handleAction(t, a)}
              />
            ))}
          </ul>
        </section>
      )}

      <section aria-label="All transfers">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className={HEADING}>All transfers</h2>
          <FilterChips
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { key: 'all', label: 'All' },
              { key: 'in', label: 'Coming in' },
              { key: 'out', label: 'Going out' },
            ]}
          />
        </div>
        {error ? (
          <p role="alert" className={cn(CARD, 'text-sm text-destructive')}>
            {apiMessage(error)}
          </p>
        ) : shown.length === 0 ? (
          <p className={cn(CARD, 'py-10! text-center text-sm text-muted-foreground')}>
            {isFetching
              ? 'Loading…'
              : transfers.length
                ? `Nothing is ${show === 'in' ? 'coming in' : 'going out'}.`
                : 'No transfers in or out of this branch yet.'}
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            {shown.map((t) => (
              <li
                key={t.id}
                aria-label={t.number}
                className="grid gap-x-8 gap-y-3 p-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1.4fr)]"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-2 font-semibold text-foreground">
                    {t.fromBranch.name} <ArrowRight className="size-4" aria-label="to" /> {t.toBranch.name}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {[t.number, t.requestedByName ?? t.dispatchedByName].filter(Boolean).join(' · ')}
                  </p>
                  {t.note && <p className="text-sm text-muted-foreground">Note: {t.note}</p>}
                  {t.toBranch.type === 'storage' && (
                    <Link
                      href={`/internal/inventory/transfer/${t.id}/print`}
                      target="_blank"
                      aria-label={`Print delivery form ${t.number}`}
                      className="mt-1 inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                    >
                      <Printer className="size-4" aria-hidden /> Print delivery form
                    </Link>
                  )}
                </div>
                <Items transfer={t} />
                <Progress transfer={t} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}

type WaitingProps = {
  transfer: TransferRow;
  actions: TransferAction[];
  /** The action being saved now, on any transfer. */
  busy: { id: string; action: TransferAction } | undefined;
  onAction: (a: TransferAction) => void;
};

function WaitingCard({ transfer: t, actions, busy, onAction }: WaitingProps) {
  if (isFromLocation(t)) return <LocationCard transfer={t} busy={busy} onAction={onAction} />;
  const isArriving = t.status === 'dispatched';
  const by = isArriving ? t.dispatchedByName : t.requestedByName;
  return (
    <li
      aria-label={t.number}
      className="flex flex-col gap-3 rounded-xl border border-l-[5px] border-border border-l-primary bg-card p-4 shadow-sm"
    >
      <div>
        <h3 className="text-lg font-semibold text-foreground">
          {isArriving ? `Arriving from ${t.fromBranch.name}` : `${t.toBranch.name} is asking for stock`}
        </h3>
        <p className="text-sm text-muted-foreground">
          {[t.number, `${isArriving ? 'sent' : 'asked'} ${manilaDateTime((isArriving && t.dispatchedAt) || t.createdAt)}`, by]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <div className="rounded-lg bg-muted px-3 py-2">
        <Items transfer={t} />
      </div>
      {t.note && <p className="text-sm text-muted-foreground">Note: {t.note}</p>}
      <div className="mt-auto flex gap-2.5">
        {actions.map((a) => (
          <LoadingButton
            key={a}
            variant={a === 'decline' ? 'outline' : 'default'}
            className={cn('h-11', a === 'decline' ? 'px-5 text-destructive' : 'flex-1')}
            aria-label={`${ACTION[a].label} ${t.number}`}
            disabled={!!busy}
            isLoading={busy?.id === t.id && busy.action === a}
            loadingText={ACTION[a].busy}
            onClick={() => onAction(a)}
          >
            {ACTION[a].label}
          </LoadingButton>
        ))}
      </div>
    </li>
  );
}

/** A request to a location: nobody there uses the app, so this branch prints the form, then receives or cancels. */
function LocationCard({ transfer: t, busy, onAction }: Omit<WaitingProps, 'actions'>) {
  const base = `/internal/inventory/transfer/${encodeURIComponent(t.id)}`;
  return (
    <li
      aria-label={t.number}
      className="flex flex-col gap-3 rounded-xl border border-l-[5px] border-border border-l-primary bg-card p-4 shadow-sm"
    >
      <div>
        <h3 className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <Warehouse className="size-5" aria-hidden /> Asking {t.fromBranch.name}
        </h3>
        <p className="text-sm text-muted-foreground">
          {[t.number, `asked ${manilaDateTime(t.createdAt)}`, t.requestedByName].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div className="rounded-lg bg-muted px-3 py-2">
        <Items transfer={t} />
      </div>
      {t.note && <p className="text-sm text-muted-foreground">Note: {t.note}</p>}
      <p className="text-sm text-muted-foreground">
        Nobody at this location uses the app. Print the form and send it there, then receive what arrives.
      </p>
      <div className="mt-auto flex flex-wrap gap-2.5">
        <LoadingButton
          variant="outline"
          className="h-11 px-4 text-destructive"
          aria-label={`Cancel request ${t.number}`}
          disabled={!!busy}
          isLoading={busy?.id === t.id && busy.action === 'cancel'}
          loadingText={ACTION.cancel.busy}
          onClick={() => onAction('cancel')}
        >
          Cancel request
        </LoadingButton>
        <Button asChild variant="outline" className="h-11">
          <Link href={`${base}/print`} target="_blank" aria-label={`Print request form ${t.number}`}>
            <Printer /> Print request form
          </Link>
        </Button>
        <Button asChild className="h-11 flex-1">
          <Link href={`${base}/receive`} aria-label={`Receive ${t.number}`}>
            <ArrowDownToLine /> Receive
          </Link>
        </Button>
      </div>
    </li>
  );
}

function Items({ transfer }: { transfer: TransferRow }) {
  return (
    <ul className="min-w-0 space-y-1 text-sm text-foreground">
      {transfer.lines.map((l) => {
        // From a location what arrived can differ from what was asked for.
        const differs = l.receivedQty !== null && l.receivedQty !== l.quantity;
        return (
          <li key={l.productId} className="flex justify-between gap-4">
            <span>{l.name}</span>
            <span className="text-right whitespace-nowrap">
              <span className={differs ? 'text-muted-foreground' : 'font-semibold'}>
                {formatQty(l.unit, l.quantity)}
                {differs && ' requested'}
              </span>
              {differs && (
                <span className="block font-semibold">{l.receivedQty ? `${formatQty(l.unit, l.receivedQty)} received` : 'Not sent'}</span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

type Step = { label: string; at: string | null; text?: string; isNow: boolean };

function stepsOf(t: TransferRow): Step[] {
  // Stock sent without a request has no one who asked.
  const requested: Step =
    t.requestedByName || t.status === 'requested' || t.status === 'cancelled'
      ? { label: 'Requested', at: t.createdAt, isNow: t.status === 'requested' }
      : { label: 'No request', at: null, text: 'Sent directly', isNow: false };
  if (t.status === 'cancelled') return [requested, { label: isFromLocation(t) ? 'Cancelled' : 'Declined', at: t.cancelledAt, isNow: true }];
  // Nobody at a location confirms: sent there means done.
  if (t.toBranch.type === 'storage')
    return [
      { label: 'Sent', at: t.dispatchedAt, isNow: false },
      { label: 'At location', at: t.receivedAt, isNow: true },
    ];
  // A location never sends in the app: requested, then received.
  if (isFromLocation(t)) return [requested, { label: 'Received', at: t.receivedAt, isNow: t.status === 'received' }];
  return [
    requested,
    { label: 'Sent', at: t.dispatchedAt, isNow: t.status === 'dispatched' },
    { label: 'Received', at: t.receivedAt, isNow: t.status === 'received' },
  ];
}

function Progress({ transfer: t }: { transfer: TransferRow }) {
  return (
    <ol aria-label="Progress" className="flex min-w-0 gap-1.5">
      {stepsOf(t).map((s) => (
        <li
          key={s.label}
          aria-current={s.isNow ? 'step' : undefined}
          className={cn(
            'min-w-0 flex-1 border-t-4 pt-2 text-sm',
            s.label === 'Declined' || s.label === 'Cancelled'
              ? 'border-destructive'
              : s.at || s.text
                ? 'border-green-700'
                : 'border-border',
            s.at || s.text ? 'text-foreground' : 'text-muted-foreground',
          )}
        >
          <span className={s.isNow ? 'font-bold' : 'font-medium'}>{s.label}</span>
          <span className="block text-muted-foreground">{s.at ? manilaDateTime(s.at) : (s.text ?? 'Waiting')}</span>
        </li>
      ))}
    </ol>
  );
}
