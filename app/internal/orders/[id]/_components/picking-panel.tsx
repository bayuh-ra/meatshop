'use client';

// Picking a confirmed order line by line. Saving recomputes the order's money on the server; "Mark ready" stays
// the order's own lifecycle button.
import { useState } from 'react';
import { toast } from 'sonner';
import { Scissors, StickyNote } from 'lucide-react';
import { usePickOrder } from '@/hooks/use-pick-order';
import type { OrderRow } from '@/hooks/use-orders';
import { refusalMessage } from '@/lib/api-client';
import { PICK_LABEL, pickChanges, type PickDraft } from '@/lib/orders/picking';
import { cn } from '@/lib/utils';
import { Card, CardTitle, ICON, RedButton } from '@/app/internal/orders/[id]/_components/parts';

const CHOICES = ['picked', 'short', 'out_of_stock', 'removed'] as const;
const kg = (grams: number) => (grams / 1000).toFixed(3);

export function PickingPanel({ order }: { order: OrderRow }) {
  const save = usePickOrder();
  // Only what the picker has touched, so a background refresh never overwrites an edit.
  const [draft, setDraft] = useState<PickDraft>({});
  const { changes, error } = pickChanges(order.orderItems, draft);
  const waiting = order.orderItems.filter((it) => (draft[it.id]?.pickStatus ?? it.pickStatus) === 'pending').length;

  const edit = (id: string, patch: PickDraft[string]) => setDraft((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  const submit = () => {
    if (error) return toast.error(error);
    save.mutate(
      { id: order.id, items: changes },
      {
        onSuccess: () => {
          setDraft({});
          toast.success(`${order.number}: picking saved`);
        },
        onError: (e) => toast.error(refusalMessage(e)),
      },
    );
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-baseline gap-x-3 px-4 sm:px-6 py-4 border-b border-[#eadfd6]">
        <CardTitle>Picking</CardTitle>
        <span className="text-sm text-gray-500">{waiting === 0 ? 'All items checked' : `${waiting} left to pick`}</span>
      </div>
      <ul className="divide-y divide-[#f0e7df]">
        {order.orderItems.map((it) => {
          const status = draft[it.id]?.pickStatus ?? it.pickStatus;
          return (
            <li key={it.id} className="px-4 sm:px-6 py-4 space-y-3">
              <div>
                <p className="font-semibold text-[15px] leading-snug break-words">{it.productName}</p>
                <p className="mt-0.5 text-[13px] text-[#5b4f4b]">
                  {it.soldByWeight
                    ? `Est. ${kg(it.estWeightG ?? 0)} kg${it.quantity > 1 ? ` · ${it.quantity} packs` : ''}`
                    : `Qty ${it.quantity}`}
                </p>
                {it.cutName && <p className="mt-1 text-[13px] font-semibold text-primary flex items-center gap-1.5"><Scissors className="w-3.5 h-3.5 shrink-0" {...ICON} />{it.cutName}</p>}
                {it.note && <p className="mt-1 text-[13px] text-amber-800 flex items-center gap-1.5"><StickyNote className="w-3.5 h-3.5 shrink-0" {...ICON} />{it.note}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div role="group" aria-label={`Pick status of ${it.productName}`} className="grid grid-cols-2 sm:flex gap-2 w-full sm:w-auto">
                  {CHOICES.map((choice) => (
                    <button key={choice} type="button" aria-pressed={status === choice} onClick={() => edit(it.id, { pickStatus: choice })}
                      className={cn(
                        'h-11 sm:h-9 rounded-lg border px-3 text-sm font-medium transition-colors',
                        status !== choice ? 'border-[#eadfd6] bg-white text-[#1d1716] hover:bg-background'
                          : choice === 'picked' ? 'border-green-600 bg-green-600 text-white'
                          : choice === 'short' ? 'border-amber-500 bg-amber-500 text-white'
                          : 'border-[#d6202a] bg-[#d6202a] text-white',
                      )}>
                      {PICK_LABEL[choice]}
                    </button>
                  ))}
                </div>
                {it.soldByWeight && (
                  <label className="flex items-center gap-2 text-[13px] text-[#5b4f4b]">
                    Weighed
                    <input type="number" inputMode="decimal" min="0" step="0.001"
                      value={draft[it.id]?.kg ?? (it.actualWeightG ? kg(it.actualWeightG) : '')}
                      onChange={(e) => edit(it.id, { kg: e.target.value })}
                      className="h-11 sm:h-9 w-28 rounded-lg border border-[#eadfd6] bg-white px-3 text-sm text-[#1d1716]" />
                    kg
                  </label>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="px-4 sm:px-6 py-4 border-t border-[#eadfd6] flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-[#5b4f4b] max-w-md">
          {error ?? (changes.length > 0
            ? 'Not saved yet. Save before marking the order ready.'
            : 'Out of stock and removed items come off the total. Picked and short items keep their full price.')}
        </p>
        <RedButton onClick={submit} disabled={save.isPending || (changes.length === 0 && !error)}>
          {save.isPending ? 'Saving…' : 'Save picking'}
        </RedButton>
      </div>
    </Card>
  );
}
