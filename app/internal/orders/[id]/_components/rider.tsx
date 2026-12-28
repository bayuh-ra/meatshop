'use client';

// The rider strip on the staff order page. Choosing a rider is AssignRiderDialog.
import { AlertTriangle, Bike, Phone } from 'lucide-react';
import { VEHICLE_LABEL } from '@/components/delivery/helpers';
import type { OrderRow } from '@/prisma/helper/order';
import type { RiderRow } from '@/types/rider';
import { Card, CardTitle, ICON } from '@/app/internal/orders/[id]/_components/parts';

/** `rider` is missing while the list loads, or when this role may not read riders. */
export function RiderStrip({ order, rider, blocked }: { order: OrderRow; rider?: RiderRow; blocked: boolean }) {
  const done = order.status === 'delivered' || order.status === 'cancelled';
  return (
    <Card className="p-5 sm:p-6">
      <CardTitle>Rider</CardTitle>
      {order.riderId ? (
        <div className="mt-4 flex items-center gap-3 sm:gap-4 rounded-xl bg-[#e6ecf8] px-3.5 sm:px-4 py-3.5">
          <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#2c4f9e] text-white flex items-center justify-center shrink-0"><Bike className="w-5 h-5" {...ICON} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-base sm:text-lg font-semibold text-[#1d2f5e] truncate">{rider?.name ?? 'Rider assigned'}</p>
            {rider && <p className="text-sm text-[#3b5aa0] leading-snug">{VEHICLE_LABEL[rider.vehicle]} · {rider.plateNo}</p>}
          </div>
          {rider?.phone && (
            <a href={`tel:${rider.phone.replace(/\s+/g, '')}`} aria-label={`Call ${rider.name}`}
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white text-[#2c4f9e] flex items-center justify-center shrink-0 shadow-sm hover:bg-[#f5f8fd]">
              <Phone className="w-5 h-5" {...ICON} />
            </a>
          )}
        </div>
      ) : (
        <p className="mt-2 text-sm text-[#5b4f4b]">
          {done ? 'No rider was assigned.' : order.status === 'ready' || order.status === 'failed_delivery' ? 'No rider assigned yet.' : 'A rider can be assigned once the order is ready.'}
        </p>
      )}
      {blocked && !done && (
        <p className="mt-3 text-sm font-medium text-primary flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" {...ICON} />This rider can no longer deliver</p>
      )}
    </Card>
  );
}
