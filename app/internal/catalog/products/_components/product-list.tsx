'use client';

// Product list: search, order, ticking many products, and one line per product grouped by category.

import { Fragment, useState } from 'react';
import { Eye, EyeOff, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import type { PriceBranch } from '@/types/pricing';
import type { ProductRow } from '@/types/product';
import { useSetOnlineMany, useUpdateProduct } from '@/hooks/use-products';
import { PriceDialog } from '@/app/internal/catalog/pricing/_components/price-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { FIELD, apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { LOOK_TITLE } from './needs-a-look';
import { NO_FILTER, SORTS, type ListRow, type ProductFilter, type Sort } from './product-filter';
import { COLUMNS, ProductLine } from './product-line';

const PAGE = 40;
const SORT_LABEL: Record<Sort, string> = { category: 'Category', stock: 'Lowest stock', price: 'Price' };
const count = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'product' : 'products'}`;
const isFiltered = (f: ProductFilter) => !!f.q.trim() || f.categoryId !== 'all' || f.look !== null;

type Props = {
  products: ProductRow[];
  /** The products to show, already filtered and in order. */
  rows: ListRow[];
  filter: ProductFilter;
  onFilter: (patch: Partial<ProductFilter>) => void;
  branch: PriceBranch | undefined;
  canSwitch: boolean;
  canEdit: boolean;
  footnote: string;
};

export function ProductList({ products, rows, filter, onFilter, branch, canSwitch, canEdit, footnote }: Props) {
  const [limit, setLimit] = useState(PAGE);
  const [ticked, setTicked] = useState<string[]>([]);
  const [pricingId, setPricingId] = useState<string | null>(null);
  const [stopping, setStopping] = useState<ProductRow | null>(null);
  const setOnline = useSetOnlineMany();
  const update = useUpdateProduct();

  const shown = rows.slice(0, limit);
  const shownIds = shown.map((r) => r.product.id);
  const tickedShown = shownIds.filter((id) => ticked.includes(id)).length;
  const groupCount = new Map<string, number>();
  for (const r of rows) groupCount.set(r.group.id, (groupCount.get(r.group.id) ?? 0) + 1);
  // Looked up again on every change, so the pop-up has the newest prices when someone else changed one.
  const priced = products.find((p) => p.id === pricingId);

  const show = (ids: string[], online: boolean) => {
    if (!branch) return;
    const done = online ? 'shown in the app' : 'hidden from the app';
    setOnline.mutate(
      { ids, branchId: branch.id, online },
      {
        onSuccess: ({ changed, skipped }) => {
          setTicked([]);
          if (changed) toast.success(`${count(changed)} ${done} at ${branch.name}`);
          else if (!skipped.length) toast.info(`Already ${done}`);
          if (skipped.length) {
            const first = skipped.slice(0, 3).map((s) => `${s.name}: ${s.reason}`).join('. ');
            toast.error(`${count(skipped.length)} can't be shown yet`, { description: skipped.length > 3 ? `${first}. And ${skipped.length - 3} more.` : `${first}.`, duration: 10_000 });
          }
        },
        onError: (err) => toast.error(apiMessage(err)),
      },
    );
  };
  const setActive = (p: ProductRow, isActive: boolean) =>
    update.mutate(
      { id: p.id, values: { isActive } },
      {
        onSuccess: () => {
          setStopping(null);
          toast.success(isActive ? `${p.name} is active. Switch it on to show it in the app.` : `${p.name} is inactive`);
        },
        onError: (err) => toast.error(apiMessage(err)),
      },
    );

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-sm" aria-label="Products">
      <div className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-0 flex-1 basis-full sm:basis-60">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              aria-label="Search products"
              placeholder="Search name, code or barcode"
              className={cn(FIELD, 'h-11 pl-9')}
              value={filter.q}
              onChange={(e) => onFilter({ q: e.target.value })}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Sort</span>
            <div className="inline-flex rounded-xl bg-stone-200/70 p-1" role="group" aria-label="Sort products">
              {SORTS.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={filter.sort === k}
                  onClick={() => onFilter({ sort: k })}
                  className={cn('h-9 rounded-lg px-3 text-sm whitespace-nowrap', filter.sort === k ? 'bg-card font-semibold text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                >
                  {SORT_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {canSwitch && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-foreground">
              <Checkbox
                disabled={!shown.length}
                checked={tickedShown > 0 && (tickedShown === shown.length || 'indeterminate')}
                onCheckedChange={(v) => setTicked((cur) => (v === true ? [...new Set([...cur, ...shownIds])] : cur.filter((id) => !shownIds.includes(id))))}
              />
              Select shown
            </label>
          )}
          <span className="text-muted-foreground" aria-live="polite">{count(rows.length)}</span>
          {filter.look && (
            <button
              type="button"
              aria-label={`Clear ${LOOK_TITLE[filter.look]}`}
              onClick={() => onFilter({ look: null })}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary/5 px-2.5 text-xs font-medium text-primary"
            >
              {LOOK_TITLE[filter.look]} <X className="size-3.5" aria-hidden />
            </button>
          )}
          {ticked.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              <span className="font-semibold text-foreground">{ticked.length} selected</span>
              <Button type="button" variant="outline" size="sm" disabled={setOnline.isPending} onClick={() => show(ticked, true)}>
                <Eye /> Show in app
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={setOnline.isPending} onClick={() => show(ticked, false)}>
                <EyeOff /> Hide from app
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setTicked([])}>Clear</Button>
            </div>
          )}
        </div>
      </div>

      <div aria-hidden className={cn('hidden gap-x-3 border-t border-border bg-stone-100 px-4 py-2.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase xl:grid', COLUMNS)}>
        <span className="col-start-2">Product</span>
        <span>Code</span>
        <span className="truncate pr-10 text-right">Price</span>
        <span>Stock</span>
        <span className="text-center whitespace-nowrap">In app</span>
      </div>

      {shown.length === 0 ? (
        <div className="border-t border-border px-5 py-12 text-center text-sm text-muted-foreground">
          <p>{isFiltered(filter) ? 'No products match these filters.' : 'No products yet.'}</p>
          {isFiltered(filter) && (
            <button type="button" className="mt-1 font-semibold text-primary hover:underline" onClick={() => onFilter({ ...NO_FILTER, sort: filter.sort, branchId: filter.branchId })}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <ul>
          {shown.map((r, i) => (
            <Fragment key={r.product.id}>
              {filter.sort === 'category' && r.group.id !== shown[i - 1]?.group.id && (
                <li className="flex items-center gap-2 border-t border-border bg-stone-50 px-4 py-2 text-xs font-semibold tracking-[0.12em] text-foreground uppercase">
                  {r.group.name} <span className="font-medium text-muted-foreground">{groupCount.get(r.group.id)}</span>
                </li>
              )}
              <ProductLine
                row={r}
                canSwitch={canSwitch}
                canEdit={canEdit}
                selected={ticked.includes(r.product.id)}
                onSelect={(on) => setTicked((cur) => (on ? [...cur, r.product.id] : cur.filter((id) => id !== r.product.id)))}
                onPrice={() => setPricingId(r.product.id)}
                onOnline={(online) => show([r.product.id], online)}
                onActive={(active) => (active ? setActive(r.product, true) : setStopping(r.product))}
              />
            </Fragment>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-border px-4 py-4 text-sm text-muted-foreground">
        <span>Showing {shown.length} of {rows.length}</span>
        {rows.length > shown.length && (
          <Button type="button" variant="outline" onClick={() => setLimit((n) => n + PAGE)}>Show {Math.min(PAGE, rows.length - shown.length)} more</Button>
        )}
        {footnote && <span className="text-xs">{footnote}</span>}
      </div>

      <PriceDialog
        isOpen={!!priced}
        onClose={() => setPricingId(null)}
        branches={priced?.branches.map((b) => ({ id: b.branchId, name: b.branchName })) ?? []}
        row={priced ? { productId: priced.id, sku: priced.sku, name: priced.name, unit: priced.unit, prices: Object.fromEntries(priced.branches.map((b) => [b.branchId, { priceCents: b.priceCents }])) } : null}
      />

      <Dialog open={stopping !== null} onOpenChange={(open) => !open && !update.isPending && setStopping(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Make {stopping?.name} inactive?</DialogTitle>
            <DialogDescription>It is hidden from the app at every branch and can&apos;t be sold. Its history is kept, and you can make it active again.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={update.isPending} onClick={() => setStopping(null)}>Cancel</Button>
            <Button variant="destructive" disabled={update.isPending} onClick={() => stopping && setActive(stopping, false)}>
              {update.isPending ? 'Saving…' : 'Make inactive'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
