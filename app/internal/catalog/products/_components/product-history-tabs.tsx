// The history tables of one product. Read only.

import type { ReactNode } from 'react';
import { MOVEMENT_LABEL } from '@/types/inventory';
import type { PriceChange } from '@/types/pricing';
import type { ProductUnit } from '@/types/product';
import type { CostChange, ProductMovement, SupplierSummary } from '@/types/product-history';
import { formatQty } from '@/schema/inventory';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { peso } from '@/app/internal/catalog/_components/form-styles';

/** Same as services/inventory/movements.ts MOVEMENTS_LIMIT. */
const LIMIT = 500;

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** "+₱5.00", "−₱5.00"; "First delivery" or "First price" when there was none before. */
function change(oldCents: number | null, newCents: number | null, first: string): string {
  if (oldCents === null || newCents === null) return first;
  return `${newCents > oldCents ? '+' : '−'}${peso(Math.abs(newCents - oldCents))}`;
}

function History({ head, rows, empty, note }: { head: string[]; rows: { id: string; cells: ReactNode[] }[]; empty: string; note?: string }) {
  if (!rows.length) return <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-sm">{empty}</p>;
  return (
    <section className="min-w-0 rounded-xl border border-border bg-card shadow-sm">
      {(note || rows.length >= LIMIT) && (
        <p className="border-b border-border px-4 py-3 text-sm text-muted-foreground">{rows.length >= LIMIT ? `Showing the newest ${LIMIT}.` : note}</p>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            {head.map((h) => (
              <TableHead key={h}>{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              {r.cells.map((c, i) => (
                <TableCell key={head[i]}>{c ?? '—'}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

export function MovementTab({ rows }: { rows: ProductMovement[] }) {
  return (
    <History
      head={['Date', 'Branch', 'Type', 'Quantity', 'Reason', 'By']}
      empty="No stock movement yet. It appears here when stock is received, sold, adjusted, counted or transferred."
      rows={rows.map((m) => ({
        id: m.id,
        cells: [when(m.at), m.branchName, MOVEMENT_LABEL[m.type], `${m.quantity > 0 ? '+' : ''}${formatQty(m.unit, m.quantity)}`, m.reason, m.byName],
      }))}
    />
  );
}

export function CostTab({ rows, unit }: { rows: CostChange[]; unit: string }) {
  return (
    <History
      head={['Delivered', 'Branch', 'Old cost', 'New cost', 'Change', 'Supplier', 'Receiving no.']}
      empty="No cost yet. Record a delivery in Inventory › Receiving and its cost appears here."
      note={`Cost per ${unit}. Shows the first delivery, then each time the cost changed.`}
      rows={rows.map((c) => ({
        id: c.id,
        cells: [when(c.at), c.branchName, c.oldCents === null ? null : peso(c.oldCents), peso(c.newCents), change(c.oldCents, c.newCents, 'First delivery'), c.supplierName, c.number],
      }))}
    />
  );
}

export function PriceTab({ rows }: { rows: PriceChange[] }) {
  return (
    <History
      head={['Date', 'Branch', 'Old price', 'New price', 'Change', 'By']}
      empty="No price changes yet. Change prices in Price Lists."
      rows={rows.map((c) => ({
        id: c.id,
        cells: [
          when(c.at),
          c.branchName,
          c.oldCents === null ? null : peso(c.oldCents),
          c.newCents === null ? null : peso(c.newCents),
          change(c.oldCents, c.newCents, 'First price'),
          c.byName,
        ],
      }))}
    />
  );
}

export function SupplierTab({ rows, unit }: { rows: SupplierSummary[]; unit: ProductUnit }) {
  return (
    <History
      head={['Supplier', 'Last delivery', 'Last cost', 'Deliveries', 'Total received']}
      empty="No supplier yet. Record a delivery in Inventory › Receiving and its supplier appears here."
      rows={rows.map((s) => ({
        id: s.supplierId ?? 'none',
        cells: [s.supplierName ?? 'Not recorded', when(s.lastAt), peso(s.lastCostCents), s.deliveries, formatQty(unit, s.quantity)],
      }))}
    />
  );
}
