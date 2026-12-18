'use client';

// The batches of one product that still hold stock, earliest expiry first. Expired batches are marked.

import type { StockRow } from '@/types/inventory';
import { formatQty } from '@/schema/inventory';
import { useBatches } from '@/hooks/use-inventory';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { apiMessage } from '@/app/internal/catalog/_components/form-styles';

const day = (iso: string) => new Date(`${iso}T00:00:00+08:00`).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric' });
const when = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric' });

export function BatchesSheet({ row, onClose }: { row: StockRow | null; onClose: () => void }) {
  const { data: batches = [], isFetching, error } = useBatches(row?.branchProductId ?? null);

  return (
    <Sheet open={!!row} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full max-w-full overflow-y-auto sm:max-w-[520px]">
        {row && (
          <>
            <SheetHeader>
              <SheetTitle>Batches: {row.name}</SheetTitle>
              <SheetDescription>
                {row.sku} · on hand {formatQty(row.unit, row.onHand)}
              </SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-4">
              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {apiMessage(error)}
                </p>
              ) : batches.length === 0 ? (
                <p className="text-sm text-muted-foreground">{isFetching ? 'Loading…' : 'No stock in any batch.'}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Batch</TableHead>
                      <TableHead>Received</TableHead>
                      <TableHead>Expiry</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {batches.map((b) => (
                      <TableRow key={b.id}>
                        <TableCell>{b.batchCode ?? '—'}</TableCell>
                        <TableCell className="whitespace-nowrap">{when(b.receivedAt)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {day(b.expiryDate)}
                          {b.expired && <span className="ml-2 rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-800">Expired</span>}
                        </TableCell>
                        <TableCell className="text-right font-semibold whitespace-nowrap">{formatQty(row.unit, b.quantity)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
