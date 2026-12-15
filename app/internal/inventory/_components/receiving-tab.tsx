'use client';

// Receiving: stock received from suppliers at one branch (newest first) and the "Receive stock" dialog.

import { Plus } from 'lucide-react';
import { useReceivings } from '@/hooks/use-inventory';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { apiMessage, peso } from '@/app/internal/catalog/_components/form-styles';
import { ReceiveDialog } from './receive-dialog';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function ReceivingTab({ branchId, canCreate, today }: { branchId: string; canCreate: boolean; today: string }) {
  const { data, isFetching, error } = useReceivings(branchId);
  const dialog = useFormDialog<null>();
  const receivings = data?.receivings ?? [];

  return (
    <section className="min-w-0 rounded-xl border border-border bg-card shadow-sm" aria-label="Receiving">
      <div className="flex items-center justify-between gap-3 border-b border-border p-4">
        <p className="text-sm text-muted-foreground">Stock received from suppliers. Each line becomes a batch with its own expiry date.</p>
        {canCreate && (
          <Button onClick={() => dialog.open()}>
            <Plus /> Receive stock
          </Button>
        )}
      </div>

      {error ? (
        <p role="alert" className="p-5 text-sm text-destructive">
          {apiMessage(error)}
        </p>
      ) : receivings.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">{isFetching ? 'Loading…' : 'Nothing received at this branch yet.'}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Number</TableHead>
              <TableHead>Received</TableHead>
              <TableHead>Supplier</TableHead>
              <TableHead>Receipt no.</TableHead>
              <TableHead className="text-right">Lines</TableHead>
              <TableHead className="text-right">Total cost</TableHead>
              <TableHead>By</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {receivings.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="pl-4 font-medium whitespace-nowrap">{r.number}</TableCell>
                <TableCell className="text-sm whitespace-nowrap text-muted-foreground">{when(r.receivedAt)}</TableCell>
                <TableCell className="text-sm">{r.supplierName ?? '—'}</TableCell>
                <TableCell className="text-sm">{r.receiptNo}</TableCell>
                <TableCell className="text-right">{r.lineCount}</TableCell>
                <TableCell className="text-right font-semibold whitespace-nowrap">{peso(r.totalCents)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{r.receivedByName ?? '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <ReceiveDialog isOpen={dialog.isOpen} branchId={branchId} suppliers={data?.suppliers ?? []} today={today} onClose={dialog.close} />
    </section>
  );
}
