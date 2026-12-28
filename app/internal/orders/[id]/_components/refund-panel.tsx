'use client';

// Recording money staff hand back on a finished order. The server caps every amount and moves any stock.
import { useState } from 'react';
import { toast } from 'sonner';
import { useCreateRefund, useRefunds } from '@/hooks/use-refunds';
import type { OrderRow } from '@/hooks/use-orders';
import { refusalMessage } from '@/lib/api-client';
import { fmtDateTime } from '@/lib/logic';
import { canRestockOrder, isRestockable, refundDraft, refundLines, type RefundDraft } from '@/lib/orders/refunds';
import { cn } from '@/lib/utils';
import { Card, CardTitle, RedButton } from '@/app/internal/orders/[id]/_components/parts';

const peso = (cents: number) => `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const MODES = [['items', 'Choose items'], ['amount', 'An amount'], ['full', 'Everything left']] as const;
const inputClass = 'h-11 sm:h-9 rounded-lg border border-[#eadfd6] bg-white px-3 text-sm text-[#1d1716]';
const EMPTY = { picked: {} as Record<string, string>, amount: '', reason: '', restock: false };

export function RefundPanel({ order }: { order: OrderRow }) {
  const refunds = useRefunds(order.id);
  const save = useCreateRefund(order.id);
  const [mode, setMode] = useState<RefundDraft['mode']>('items');
  const [form, setForm] = useState(EMPTY);
  // One per refund the staff member means to make, so a save retried after a dropped connection is not paid twice.
  const [key, setKey] = useState(() => crypto.randomUUID());
  // The request waiting for a second press. Changing anything on the form disarms it.
  const [armed, setArmed] = useState('');

  // Cash due, as the server caps it: wallet credit is not handed back in cash.
  const left = Math.max(0, order.amountDueCents - order.refundedCents);
  const restockable = canRestockOrder(order.status) && mode !== 'amount';
  const draft = refundDraft({ ...form, mode, restock: restockable && form.restock, leftCents: left });
  const signature = 'request' in draft ? JSON.stringify(draft.request) : '';
  const confirming = !!signature && armed === signature;
  const lines = refundLines(order.orderItems, refunds.data ?? []).filter((l) => l.remainingCents > 0);
  const patch = (p: Partial<typeof EMPTY>) => setForm((f) => ({ ...f, ...p }));
  const tick = (id: string, amountCents: number | null) => {
    const picked = { ...form.picked };
    if (amountCents === null) delete picked[id];
    else picked[id] = (amountCents / 100).toFixed(2);
    patch({ picked });
  };

  const submit = () => {
    if (!('request' in draft)) return toast.error(draft.error);
    if (!confirming) return setArmed(signature);
    save.mutate(
      { ...draft.request, idempotencyKey: key },
      {
        onSuccess: ({ refund }) => {
          toast.success(`${order.number}: ${peso(refund.amountCents)} refund recorded`);
          setForm(EMPTY);
          setKey(crypto.randomUUID());
        },
        onError: (e) => toast.error(refusalMessage(e)),
        onSettled: () => setArmed(''),
      },
    );
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-baseline gap-x-3 px-4 sm:px-6 py-4 border-b border-[#eadfd6]">
        <CardTitle>Refund</CardTitle>
        <span className="text-sm text-gray-500">{peso(order.refundedCents)} of {peso(order.amountDueCents)} refunded</span>
      </div>

      {refunds.data && refunds.data.length > 0 && (
        <ul className="divide-y divide-[#f0e7df] border-b border-[#eadfd6]">
          {refunds.data.map((r) => (
            <li key={r.id} className="px-4 sm:px-6 py-3 flex justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="break-words">{r.reason}</p>
                <p className="text-xs text-gray-500">{fmtDateTime(String(r.createdAt))} · {r.createdBy.name}</p>
              </div>
              <p className="font-semibold tabular-nums shrink-0">{peso(r.amountCents)}</p>
            </li>
          ))}
        </ul>
      )}

      {left === 0 ? <p className="px-4 sm:px-6 py-4 text-sm text-[#5b4f4b]">This order is fully refunded.</p>
        : !refunds.data ? <p className="px-4 sm:px-6 py-4 text-sm text-gray-500">{refunds.error ? refusalMessage(refunds.error) : 'Loading refunds…'}</p>
        : (
          <div className="px-4 sm:px-6 py-4 space-y-4">
            <div role="group" aria-label="What to refund" className="flex flex-wrap gap-2">
              {MODES.map(([value, label]) => (
                <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)}
                  className={cn('h-11 sm:h-9 rounded-lg border px-3 text-sm font-medium transition-colors',
                    mode === value ? 'border-[#d6202a] bg-[#d6202a] text-white' : 'border-[#eadfd6] bg-white text-[#1d1716] hover:bg-background')}>
                  {label}
                </button>
              ))}
            </div>

            {mode === 'items' && (lines.length === 0 ? <p className="text-sm text-[#5b4f4b]">No item has anything left to refund. Use an amount instead.</p> : (
              <ul className="space-y-2">
                {lines.map(({ item, remainingCents }) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-3 min-h-11 sm:min-h-9 min-w-0 text-sm cursor-pointer">
                      <input type="checkbox" className="w-5 h-5 accent-[#d6202a] shrink-0" checked={item.id in form.picked}
                        onChange={(e) => tick(item.id, e.target.checked ? remainingCents : null)} />
                      <span className="break-words">{item.productName} <span className="text-gray-500">· up to {peso(remainingCents)}{isRestockable(item.pickStatus) ? '' : ' · will not restock'}</span></span>
                    </label>
                    {item.id in form.picked && (
                      <input type="number" inputMode="decimal" min="0" step="0.01" aria-label={`Amount to refund for ${item.productName}`}
                        className={cn(inputClass, 'w-32')} value={form.picked[item.id]} onChange={(e) => patch({ picked: { ...form.picked, [item.id]: e.target.value } })} />
                    )}
                  </li>
                ))}
              </ul>
            ))}

            {mode === 'amount' && (
              <label className="flex items-center gap-2 text-sm">
                Amount (₱)
                <input type="number" inputMode="decimal" min="0" step="0.01" className={cn(inputClass, 'w-36')} value={form.amount} onChange={(e) => patch({ amount: e.target.value })} />
                <span className="text-gray-500">up to {peso(left)}</span>
              </label>
            )}

            {mode === 'full' && <p className="text-sm">Refunds the <b>{peso(left)}</b> left on this order.</p>}

            <label className="block text-sm">
              Reason
              <textarea rows={2} maxLength={500} className="mt-1 w-full rounded-lg border border-[#eadfd6] bg-white px-3 py-2 text-sm" value={form.reason} onChange={(e) => patch({ reason: e.target.value })} />
            </label>

            {restockable && (
              <label className="flex items-start gap-3 text-sm cursor-pointer">
                <input type="checkbox" className="mt-0.5 w-5 h-5 accent-[#d6202a] shrink-0" checked={form.restock} onChange={(e) => patch({ restock: e.target.checked })} />
                <span>Put the items back in stock<span className="block text-[13px] text-[#5b4f4b]">Only if the goods came back and can be sold. Picked and short items only, each whole and once.</span></span>
              </label>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13px] text-[#5b4f4b] max-w-md">
                {confirming ? 'A saved refund cannot be undone here. Press again to record it.' : 'This records the refund. Hand the money back yourself.'}
              </p>
              <RedButton onClick={submit} disabled={save.isPending}>
                {save.isPending ? 'Saving…' : !('request' in draft) ? 'Refund' : `${confirming ? 'Confirm refund of' : 'Refund'} ${peso(draft.request.amountCents)}`}
              </RedButton>
            </div>
          </div>
        )}
    </Card>
  );
}
