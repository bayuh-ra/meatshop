'use client';

// Handing a pickup order over at the counter. The server checks the PIN and records the cash.
import { useState } from 'react';
import { toast } from 'sonner';
import { useCollectOrder } from '@/hooks/use-collect-order';
import type { OrderRow } from '@/hooks/use-orders';
import { refusalMessage } from '@/lib/api-client';
import { Card, CardTitle, RedButton } from '@/app/internal/orders/[id]/_components/parts';

const peso = (cents: number) => `₱${(cents / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function CollectPanel({ order }: { order: OrderRow }) {
  const collect = useCollectOrder();
  const [pin, setPin] = useState('');
  // The same cases the server marks paid.
  const takesCash =
    (order.paymentMethod === 'cod' || order.paymentMethod === 'pay_at_pickup') &&
    (order.paymentStatus === 'unpaid' || order.paymentStatus === 'partially_paid');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    collect.mutate(
      { id: order.id, pin },
      {
        onSuccess: () => toast.success(`${order.number}: Collected`),
        onError: (err) => toast.error(refusalMessage(err)),
      },
    );
  };

  return (
    <Card className="overflow-hidden">
      <div className="px-4 sm:px-6 py-4 border-b border-[#eadfd6]">
        <CardTitle>Hand over</CardTitle>
      </div>
      <form onSubmit={submit} className="px-4 sm:px-6 py-4 space-y-4">
        <p className="text-sm">
          Ask the customer for their pickup PIN.{' '}
          {takesCash && <>Take <b>{peso(order.amountDueCents)}</b> in cash before you confirm.</>}
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="block text-sm">
            Pickup PIN
            <input
              type="text" inputMode="numeric" autoComplete="off" maxLength={6}
              className="mt-1 block h-11 w-40 rounded-lg border border-[#eadfd6] bg-white px-3 text-lg font-bold tracking-widest text-[#1d1716]"
              value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            />
          </label>
          <RedButton type="submit" disabled={pin.length !== 6 || collect.isPending}>
            {collect.isPending ? 'Checking…' : takesCash ? `Cash received, hand over` : 'Hand over'}
          </RedButton>
        </div>
      </form>
    </Card>
  );
}
