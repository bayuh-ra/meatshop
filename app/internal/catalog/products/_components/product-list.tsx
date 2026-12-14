'use client';

// Product list: search, category and status filters; one row per product with its branch switches.

import { useState } from 'react';
import { ImageOff, Search } from 'lucide-react';
import { toast } from 'sonner';
import type { CategoryRow } from '@/types/category';
import type { ProductRow } from '@/types/product';
import { useSetOnline } from '@/hooks/use-products';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { FIELD, apiMessage, peso } from '@/app/internal/catalog/_components/form-styles';

export type ProductFilter = { q: string; categoryId: string; status: 'all' | 'online' | 'offline' | 'inactive' };

const STATUS: { key: ProductFilter['status']; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'online', label: 'Online' },
  { key: 'offline', label: 'Offline' },
  { key: 'inactive', label: 'Inactive in iBS' },
];

const isOnline = (p: ProductRow) => p.branches.some((b) => b.isAvailable);
export const unitLabel = (p: Pick<ProductRow, 'unit'>) => (p.unit === 'kg' ? 'kg' : 'pc');

function matches(p: ProductRow, f: ProductFilter, childrenOf: Map<string, string[]>) {
  const q = f.q.trim().toLowerCase();
  if (q && !`${p.name} ${p.posName} ${p.sku}`.toLowerCase().includes(q)) return false;
  if (f.categoryId !== 'all' && p.categoryId !== f.categoryId && !(childrenOf.get(f.categoryId) ?? []).includes(p.categoryId ?? ''))
    return false;
  if (f.status === 'online') return isOnline(p);
  if (f.status === 'offline') return p.isActive && !isOnline(p);
  if (f.status === 'inactive') return !p.isActive;
  return true;
}

/** Online switch for one product at one branch. */
export function BranchSwitch({
  product,
  branch,
  disabled,
}: {
  product: ProductRow;
  branch: ProductRow['branches'][number];
  disabled: boolean;
}) {
  const setOnline = useSetOnline();
  // Shows the new state at once; dropped when the request settles (the refreshed list takes over, or it rolls back on error).
  const [pending, setPending] = useState<boolean | null>(null);
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" onClick={(e) => e.stopPropagation()}>
      <input
        type="checkbox"
        role="switch"
        className="size-4 accent-primary"
        aria-label={`${product.name} online at ${branch.branchName}`}
        checked={pending ?? branch.isAvailable}
        disabled={disabled || setOnline.isPending}
        onChange={(e) => {
          const online = e.target.checked;
          setPending(online);
          setOnline.mutate(
            { id: product.id, branchId: branch.branchId, online },
            { onError: (err) => toast.error(apiMessage(err)), onSettled: () => setPending(null) },
          );
        }}
      />
      {branch.branchName}
    </label>
  );
}

type Props = {
  products: ProductRow[];
  categories: CategoryRow[];
  filter: ProductFilter;
  onFilter: (f: ProductFilter) => void;
  selectedId: string | null;
  onSelect?: (p: ProductRow) => void;
  canSwitch: boolean;
};

export function ProductList({ products, categories, filter, onFilter, selectedId, onSelect, canSwitch }: Props) {
  const childrenOf = new Map<string, string[]>();
  for (const c of categories) if (c.parentId) childrenOf.set(c.parentId, [...(childrenOf.get(c.parentId) ?? []), c.id]);
  const tops = categories.filter((c) => !c.parentId).sort((a, b) => a.sortOrder - b.sortOrder);
  const shown = products.filter((p) => matches(p, filter, childrenOf));

  return (
    <section className="min-w-0 rounded-xl border border-border bg-card shadow-sm" aria-label="Products">
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            aria-label="Search products"
            placeholder="Search name or code"
            className={cn(FIELD, 'h-10 pl-9')}
            value={filter.q}
            onChange={(e) => onFilter({ ...filter, q: e.target.value })}
          />
        </div>
        {tops.length > 0 && (
          <select
            aria-label="Category"
            className={cn(FIELD, 'h-10 w-auto')}
            value={filter.categoryId}
            onChange={(e) => onFilter({ ...filter, categoryId: e.target.value })}
          >
            <option value="all">All categories</option>
            {tops.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        <div className="inline-flex rounded-xl bg-muted p-1" role="group" aria-label="Status">
          {STATUS.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={filter.status === s.key}
              onClick={() => onFilter({ ...filter, status: s.key })}
              className={cn(
                'rounded-lg px-3 py-1.5 text-sm',
                filter.status === s.key ? 'bg-card font-semibold text-foreground shadow-sm' : 'text-muted-foreground',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">{products.length ? 'No products match these filters.' : 'No products yet.'}</p>
      ) : (
        <ul className="divide-y divide-border">
          {shown.map((p) => {
            const price = p.branches[0]?.priceCents;
            return (
              <li
                key={p.id}
                aria-current={p.id === selectedId ? 'true' : undefined}
                className={cn('px-4 py-3', onSelect && 'cursor-pointer hover:bg-muted/50', p.id === selectedId && 'bg-primary/5')}
                onClick={onSelect ? () => onSelect(p) : undefined}
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-[160px] flex-1">
                    <p className="truncate font-medium text-foreground">
                      {onSelect ? (
                        <button
                          type="button"
                          className="text-left hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelect(p);
                          }}
                        >
                          {p.name}
                        </button>
                      ) : (
                        p.name
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {p.sku}
                      {p.categoryName ? ` · ${p.categoryName}` : ' · No category'}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-foreground">
                    {price === undefined ? '—' : `${peso(price)}/${unitLabel(p)}`}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!p.isActive && (
                      <Badge variant="outline" className="text-destructive">
                        Inactive in iBS
                      </Badge>
                    )}
                    {p.photos.length === 0 && (
                      <Badge variant="outline" className="text-muted-foreground">
                        <ImageOff className="size-3" /> No photo
                      </Badge>
                    )}
                    <Badge variant={isOnline(p) ? 'default' : 'outline'}>{isOnline(p) ? 'Online' : 'Offline'}</Badge>
                  </div>
                </div>
                {p.branches.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    {p.branches.map((b) => (
                      <BranchSwitch key={b.branchId} product={p} branch={b} disabled={!canSwitch} />
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
