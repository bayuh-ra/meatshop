'use client';

import { Bike } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useAssignRider } from '@/hooks/use-dispatch';
import { useOrders } from '@/hooks/use-orders';
import { useRiders } from '@/hooks/use-riders';
import type { OrderRow } from '@/prisma/helper/order';
import type { RiderRow } from '@/types/rider';
import { DEFAULT_DISPATCH_RULE, DEFAULT_MAX_ACTIVE, riderCandidates } from './ranking';
import { VEHICLE_LABEL } from './helpers';

/** Assign (or, after a failed delivery, replace) the rider of one order. Mount it only while picking. */
export function AssignRiderDialog({ order, onClose, rule = DEFAULT_DISPATCH_RULE, max = DEFAULT_MAX_ACTIVE, kmOf }: {
  order: OrderRow;
  onClose: () => void;
  rule?: string;
  max?: number;
  kmOf?: (rider: RiderRow) => number;
}) {
  const riders = useRiders();
  const orders = useOrders();
  const assign = useAssignRider();
  const list = riderCandidates({ riders: riders.data ?? [], orders: orders.data ?? [], order, rule, max, kmOf });
  const current = riders.data?.find((r) => r.id === order.riderId);

  const pick = (r: RiderRow) =>
    assign.mutate(
      { id: order.id, riderId: r.id },
      {
        onSuccess: () => {
          toast.success(`${order.number} assigned to ${r.name}`);
          onClose();
        },
        onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not assign the rider'),
      },
    );

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-xl w-[calc(100%-1.5rem)] max-h-[85vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{order.riderId ? 'Reassign rider' : 'Assign rider'} · {order.number}</DialogTitle>
          <DialogDescription>Own riders of {order.branch.name}. Suggestion order: {rule}.</DialogDescription>
        </DialogHeader>
        {current && <p className="text-xs text-gray-500">Currently assigned: <b>{current.name}</b></p>}
        <div className="space-y-2">
          {riders.isLoading || orders.isLoading ? (
            <p className="text-sm text-gray-500 py-6 text-center">Loading riders…</p>
          ) : riders.isError ? (
            <p className="text-sm text-gray-500 py-6 text-center">Could not load riders. You may not have access to the rider list.</p>
          ) : list.length === 0 ? (
            <p className="text-sm text-gray-500 py-6 text-center">No rider of this branch is available to assign.</p>
          ) : (
            list.map(({ rider: r, load, full }) => (
              <div key={r.id} className="flex flex-wrap sm:flex-nowrap items-center gap-3 rounded-lg border border-gray-100 p-3">
                <div className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 bg-primary/10 text-primary">
                  <Bike className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-900">{r.name}</p>
                  <p className="text-xs text-gray-500">
                    {VEHICLE_LABEL[r.vehicle]} · {r.plateNo} · {r.status === 'online' ? 'Online' : 'Offline'} · {load} active job{load === 1 ? '' : 's'}
                    {full ? ' · At capacity' : ''}
                  </p>
                </div>
                <Button size="sm" variant="outline" className="max-sm:w-full" disabled={assign.isPending} onClick={() => pick(r)}>Assign</Button>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
