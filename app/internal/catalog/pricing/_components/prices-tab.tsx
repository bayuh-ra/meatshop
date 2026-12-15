'use client';

// Prices: one row per product, one price column per branch the user can see. Inactive products are greyed.

import { useState } from 'react';
import { Pencil, Search } from 'lucide-react';
import type { CategoryRow } from '@/types/category';
import type { PriceGrid, PriceRow } from '@/types/pricing';
import { UNIT_LABEL } from '@/schema/shop';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { FIELD, peso } from '@/app/internal/catalog/_components/form-styles';
import { PriceDialog } from './price-dialog';

/** Top categories with their subcategories, for a category picker. */
export function categoryOptions(categories: CategoryRow[]) {
  const bySort = (a: CategoryRow, b: CategoryRow) => a.sortOrder - b.sortOrder;
  const tops = categories.filter((c) => !c.parentId).sort(bySort);
  return tops.flatMap((t) => [
    { id: t.id, label: t.name },
    ...categories.filter((c) => c.parentId === t.id).sort(bySort).map((c) => ({ id: c.id, label: `— ${c.name}` })),
  ]);
}

/** The picked category and its subcategories; null = all. */
function categoryIds(categories: CategoryRow[], picked: string): Set<string> | null {
  if (picked === 'all') return null;
  return new Set([picked, ...categories.filter((c) => c.parentId === picked).map((c) => c.id)]);
}

export const unitLabel = (unit: PriceRow['unit']) => UNIT_LABEL[unit];

export function PricesTab({ grid, categories, canEdit }: { grid: PriceGrid; categories: CategoryRow[]; canEdit: boolean }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const dialog = useFormDialog<PriceRow>();

  const ids = categoryIds(categories, cat);
  const needle = q.trim().toLowerCase();
  const shown = grid.rows.filter(
    (r) => (!needle || `${r.name} ${r.sku}`.toLowerCase().includes(needle)) && (!ids || (r.categoryId !== null && ids.has(r.categoryId))),
  );

  return (
    <section className="min-w-0 rounded-xl border border-border bg-card shadow-sm" aria-label="Prices">
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            aria-label="Search products"
            placeholder="Search name or code"
            className={cn(FIELD, 'h-10 pl-9')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select aria-label="Category" className={cn(FIELD, 'h-10 w-auto')} value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="all">All categories</option>
          {categoryOptions(categories).map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {grid.branches.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">No branches to show.</p>
      ) : shown.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">{grid.rows.length ? 'No products match these filters.' : 'No products yet.'}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Product</TableHead>
              <TableHead>Category</TableHead>
              {grid.branches.map((b) => (
                <TableHead key={b.id} className="text-right">
                  {b.name}
                </TableHead>
              ))}
              {canEdit && <TableHead className="w-0" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((r) => (
              <TableRow key={r.productId} className={cn(!r.isActive && 'opacity-60')}>
                <TableCell className="pl-4">
                  <p className="font-medium text-foreground">{r.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.sku}
                    {!r.isActive && (
                      <Badge variant="outline" className="ml-2 text-destructive">
                        Inactive
                      </Badge>
                    )}
                  </p>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{r.categoryName ?? 'No category'}</TableCell>
                {grid.branches.map((b) => {
                  const p = r.prices[b.id];
                  return (
                    <TableCell key={b.id} className="text-right font-semibold whitespace-nowrap text-foreground">
                      {p ? `${peso(p.priceCents)}/${unitLabel(r.unit)}` : '—'}
                    </TableCell>
                  );
                })}
                {canEdit && (
                  <TableCell className="pr-4 text-right">
                    <Button variant="outline" size="sm" aria-label={`Edit prices of ${r.name}`} onClick={() => dialog.open(r)}>
                      <Pencil /> Edit
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <PriceDialog isOpen={dialog.isOpen} row={dialog.record} branches={grid.branches} onClose={dialog.close} />
    </section>
  );
}
