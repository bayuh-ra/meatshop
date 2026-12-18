'use client';

// One product: name and key numbers on top, then Details and its history in tabs.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import type { CategoryRow } from '@/types/category';
import type { CutRow } from '@/types/cut';
import type { PriceChange } from '@/types/pricing';
import type { ProductDetailRow, ProductRow } from '@/types/product';
import type { ProductStockHistory } from '@/types/product-history';
import { formatQty } from '@/schema/inventory';
import { useProduct } from '@/hooks/use-products';
import { PageHeader } from '@/components/page-header';
import { cn } from '@/lib/utils';
import { peso } from '@/app/internal/catalog/_components/form-styles';
import { ProductEditor } from './product-editor';
import { CostTab, MovementTab, PriceTab, SupplierTab } from './product-history-tabs';
import { PRODUCTS_PATH, lastListHref, unitLabel } from './product-links';

type Props = {
  product: ProductDetailRow;
  categories: CategoryRow[];
  cuts: CutRow[];
  /** null when the user can't see Inventory. */
  stock: ProductStockHistory | null;
  /** null when the user can't see Price Lists. */
  prices: PriceChange[] | null;
  perms: { edit: boolean; delete: boolean; switchOnline: boolean; restock: boolean };
  tab: string | undefined;
};

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 grow basis-[40%] bg-card px-4 py-2.5 sm:basis-32">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-base font-semibold break-words text-foreground">{value}</dd>
    </div>
  );
}

const dateText = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** "₱330.00 per kg", or the lowest and highest when branches differ. */
function priceText(p: ProductRow): string {
  if (!p.branches.length) return 'No price yet';
  const cents = p.branches.map((b) => b.priceCents);
  const [low, high] = [Math.min(...cents), Math.max(...cents)];
  return `${low === high ? peso(low) : `${peso(low)} to ${peso(high)}`} per ${unitLabel(p)}`;
}

export function ProductDetail({ product: initial, categories, cuts, stock, prices, perms, tab }: Props) {
  const router = useRouter();
  const { data: p = initial } = useProduct(initial);
  const tabs = [
    ...(perms.edit ? [{ key: 'details', label: 'Details' }] : []),
    ...(stock ? [{ key: 'movements', label: 'Inventory movement' }, { key: 'cost', label: 'Cost movement' }] : []),
    ...(prices ? [{ key: 'price', label: 'Price movement' }] : []),
    ...(stock ? [{ key: 'suppliers', label: 'Suppliers' }] : []),
  ];
  const [active, setActive] = useState(tabs.find((t) => t.key === tab)?.key ?? tabs[0]?.key);

  // On a phone the tabs scroll sideways: keep the open one in view.
  useEffect(() => {
    document.getElementById(`tab-${active}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);

  // The tab is kept in the address, so a refresh or a shared link opens the same one.
  const open = (key: string) => {
    setActive(key);
    window.history.replaceState(null, '', `?tab=${key}`);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(tabs.findIndex((t) => t.key === active) + step + tabs.length) % tabs.length];
    open(next.key);
    document.getElementById(`tab-${next.key}`)?.focus();
  };
  const panel = (key: string) => ({ role: 'tabpanel', id: `panel-${key}`, 'aria-labelledby': `tab-${key}` });

  return (
    <div className="flex min-h-[calc(100dvh-5.5rem)] min-w-0 flex-col sm:min-h-[calc(100dvh-6.5rem)] md:min-h-[calc(100dvh-8rem)]">
      <Link
        href={PRODUCTS_PATH}
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) return;
          e.preventDefault();
          router.push(lastListHref());
        }}
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back to products
      </Link>
      <PageHeader
        eyebrow={[p.sku, p.categoryName ?? 'No category', ...(p.isActive ? [] : ['Inactive'])].join(' · ')}
        title={p.name}
        action={
          <dl className={cn('flex flex-wrap gap-px overflow-hidden rounded-xl border border-border bg-border shadow-sm', stock && 'grow basis-full xl:max-w-4xl xl:basis-[44rem]')}>
            {stock && <Fact label="On hand" value={formatQty(p.unit, stock.onHand)} />}
            <Fact label="Price" value={priceText(p)} />
            {stock && <Fact label="Last cost" value={stock.lastDelivery ? `${peso(stock.lastDelivery.unitCostCents)} per ${unitLabel(p)}` : 'None yet'} />}
            {stock && <Fact label="Last supplier" value={stock.lastDelivery ? (stock.lastDelivery.supplierName ?? 'Not recorded') : 'None yet'} />}
          </dl>
        }
      />

      <div role="tablist" aria-label="Product sections" onKeyDown={onKeyDown} className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`tab-${t.key}`}
            aria-selected={t.key === active}
            aria-controls={`panel-${t.key}`}
            tabIndex={t.key === active ? 0 : -1}
            onClick={() => open(t.key)}
            className={cn(
              'border-b-2 px-3 py-2 text-sm whitespace-nowrap',
              t.key === active ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Details stays in the page while another tab is open, so half-typed changes are kept. */}
      {perms.edit && (
        <div {...panel('details')} hidden={active !== 'details'}>
          <ProductEditor product={p} categories={categories} cuts={cuts} canSwitch={perms.switchOnline} canRestock={perms.restock} canDelete={perms.delete} deliveryCostCents={stock?.lastDelivery?.unitCostCents ?? null} />
        </div>
      )}
      {stock && active === 'movements' && <div {...panel('movements')}><MovementTab rows={stock.movements} /></div>}
      {stock && active === 'cost' && <div {...panel('cost')}><CostTab rows={stock.costs} unit={unitLabel(p)} /></div>}
      {prices && active === 'price' && <div {...panel('price')}><PriceTab rows={prices} /></div>}
      {stock && active === 'suppliers' && <div {...panel('suppliers')}><SupplierTab rows={stock.suppliers} unit={p.unit} /></div>}

      {/* Pushes the record row to the bottom on short tabs; collapses on tall ones. */}
      <div aria-hidden className="grow" />
      <dl aria-label="Record" className="mt-4 flex flex-wrap gap-px overflow-hidden rounded-xl border border-border bg-border shadow-sm">
        <Fact label="Date created" value={dateText(p.createdAt)} />
        <Fact label="Created by" value={p.createdByName ?? 'Not recorded'} />
        <Fact label="Date modified" value={dateText(p.updatedAt)} />
        <Fact label="Modified by" value={p.updatedByName ?? 'Not recorded'} />
      </dl>
    </div>
  );
}
