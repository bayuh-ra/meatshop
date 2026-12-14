'use client';

// Products: list on the left, editor on the right (product managers). Branch staff see the list with their own branch's switch.

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Upload } from 'lucide-react';
import type { CategoryRow } from '@/types/category';
import type { CutRow } from '@/types/cut';
import type { ProductRow } from '@/types/product';
import { useProducts } from '@/hooks/use-products';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { CatalogTabs } from '@/app/internal/catalog/_components/catalog-tabs';
import { ProductList, type ProductFilter } from './product-list';
import { ProductEditor } from './product-editor';

export type ProductPerms = { edit: boolean; import: boolean; switchOnline: boolean; catalogTabs: boolean };

type Props = {
  products: ProductRow[];
  lastImport: { at: string; byLabel: string | null } | null;
  categories: CategoryRow[];
  cuts: CutRow[];
  perms: ProductPerms;
};

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function ProductsManager({ products: initial, lastImport, categories, cuts, perms }: Props) {
  const { data: products = [] } = useProducts(initial);
  const [filter, setFilter] = useState<ProductFilter>({ q: '', categoryId: 'all', status: 'all' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const picked = perms.edit ? (products.find((p) => p.id === selectedId) ?? null) : null;

  const select = (p: ProductRow) => {
    setSelectedId(p.id);
    if (window.matchMedia('(max-width: 1023px)').matches) {
      setTimeout(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
    }
  };

  const lastLine = lastImport
    ? `Last import ${new Date(lastImport.at).toLocaleString('en-PH', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${lastImport.byLabel ? ` by ${lastImport.byLabel}` : ''}`
    : 'Not imported from iBS yet';

  return (
    <div className="min-w-0">
      {perms.catalogTabs && <CatalogTabs active="products" />}
      <PageHeader
        eyebrow={`${plural(products.length, 'product', 'products')} · ${lastLine}`}
        title="Products"
        description="Codes, names, prices and units come from iBS. Here you add what the website needs and switch products online per branch."
        action={
          perms.import && (
            <Button asChild>
              <Link href="/internal/catalog/import">
                <Upload /> Import from iBS
              </Link>
            </Button>
          )
        }
      />

      <div className={perms.edit ? 'grid grid-cols-1 items-start gap-4 md:gap-5 lg:grid-cols-[minmax(0,1fr)_420px] xl:grid-cols-[minmax(0,1fr)_480px]' : ''}>
        <ProductList
          products={products}
          categories={categories}
          filter={filter}
          onFilter={setFilter}
          selectedId={picked?.id ?? null}
          onSelect={perms.edit ? select : undefined}
          canSwitch={perms.switchOnline}
        />
        {perms.edit && (
          <div ref={editorRef} className="scroll-mt-20 lg:sticky lg:top-20">
            {picked ? (
              <ProductEditor key={picked.id} product={picked} categories={categories} cuts={cuts} canSwitch={perms.switchOnline} onClose={() => setSelectedId(null)} />
            ) : (
              <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-sm">
                {products.length ? 'Pick a product to edit its website details.' : 'No products yet. Import the item list from iBS to start.'}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
