'use client';

import { Minus, Plus, Trash2 } from 'lucide-react';
import { MAX_QTY } from '@/contexts/cart';

/** "− 1 pc +". Going below 1 takes the item out of the cart. */
export function QtyStepper({ qty, unit, name, onChange }: { qty: number; unit: string; name: string; onChange: (qty: number) => void }) {
  const button = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary disabled:opacity-40';
  return (
    <div role="group" aria-label={`Quantity of ${name} in cart`} className="flex h-11 items-center justify-between gap-2 rounded-lg border border-primary bg-card px-1">
      <button type="button" className={button} aria-label={qty > 1 ? `One less ${name}` : `Remove ${name} from cart`} onClick={() => onChange(qty - 1)}>
        {qty > 1 ? <Minus className="h-4 w-4" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
      </button>
      <span aria-live="polite" className="text-sm font-semibold text-brand-ink">{qty} {unit}</span>
      <button type="button" className={button} aria-label={`One more ${name}`} disabled={qty >= MAX_QTY} onClick={() => onChange(qty + 1)}>
        <Plus className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
