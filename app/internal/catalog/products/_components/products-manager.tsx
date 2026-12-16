'use client';

// Products: what needs a look, the categories and the list, all for one branch. Add product is a pop-up; a product opens its own page.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useConfirm } from '@/components/providers/confirm-provider';
import { Plus, Upload } from 'lucide-react';
import type { CategoryRow } from '@/types/category';
import type { ProductRow } from '@/types/product';
import { useProducts } from '@/hooks/use-products';
import { FormDialog } from '@/components/forms/form-dialog';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { nextItemCode } from '@/lib/item-code';
import { cn } from '@/lib/utils';
import { CatalogTabs } from '@/app/internal/catalog/_components/catalog-tabs';
import { FIELD } from '@/app/internal/catalog/_components/form-styles';
import { CategoryRail } from './category-rail';
import { NeedsALook } from './needs-a-look';
import { ProductCreate } from './product-create';
import { NO_GROUP, filterFrom, filterQuery, filterRows, toRows, topGroups, type ProductFilter } from './product-filter';
import { PRODUCTS_PATH, rememberList } from './product-links';
import { ProductList } from './product-list';

export type ProductPerms = { edit: boolean; create: boolean; switchOnline: boolean; catalogTabs: boolean };

type Props = {
  products: ProductRow[];
  lastImport: { at: string; byLabel: string | null } | null;
  categories: CategoryRow[];
  /** Open branches the user may see. */
  branches: { id: string; name: string }[];
  perms: ProductPerms;
};

export function ProductsManager({ products: initial, lastImport, categories, branches, perms }: Props) {
  const { data: products = [] } = useProducts(initial);
  const router = useRouter();
  const searchParams = useSearchParams();
  const [filter, setFilter] = useState(() => filterFrom(searchParams));
  const onFilter = (patch: Partial<ProductFilter>) => setFilter((cur) => ({ ...cur, ...patch }));
  const [adding, setAdding] = useState<'form' | 'saved' | null>(null);
  const typed = useRef(false);
  const confirm = useConfirm();

  // Filters are kept in the address, so coming back from a product shows the same list.
  const query = filterQuery(filter);
  useEffect(() => {
    rememberList(query);
    if (window.location.search !== query) window.history.replaceState(null, '', PRODUCTS_PATH + query);
  }, [query]);

  const branch = branches.find((b) => b.id === filter.branchId) ?? branches[0];
  const rows = toRows(products, categories, branch?.id ?? '');
  const groups = [...topGroups(categories), NO_GROUP]
    .map((g) => ({ ...g, count: rows.filter((r) => r.group.id === g.id).length }))
    .filter((g) => g.id !== NO_GROUP.id || g.count > 0);

  const openAdd = () => {
    typed.current = false;
    setAdding('form');
  };
  const closeAdd = async () => {
    if (adding === 'form' && typed.current && !(await confirm({ title: 'Close without saving?', description: 'This product is not saved yet. Everything you typed will be lost.', confirmLabel: 'Discard', cancelLabel: 'Keep editing', destructive: true }))) return;
    setAdding(null);
  };

  const footnote = lastImport
    ? `Last import from iBS: ${new Date(lastImport.at).toLocaleString('en-PH', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${lastImport.byLabel ? ` by ${lastImport.byLabel}` : ''}`
    : '';

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={`Catalog · Prices & stock for ${branch?.name ?? 'no open branch'}`}
        title="Products"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {branches.length > 1 && (
              <select aria-label="Branch" className={cn(FIELD, 'h-10 w-auto')} value={branch?.id} onChange={(e) => onFilter({ branchId: e.target.value })}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            )}
            {perms.create && (
              <>
                <Button variant="outline" asChild>
                  <Link href="/internal/catalog/import">
                    <Upload /> Import from iBS
                  </Link>
                </Button>
                <Button onClick={openAdd}>
                  <Plus /> Add product
                </Button>
              </>
            )}
          </div>
        }
      />
      {perms.catalogTabs && <CatalogTabs active="products" canImport={perms.create} />}

      <NeedsALook rows={rows} branchName={branch?.name ?? 'this branch'} value={filter.look} onChange={(look) => onFilter({ look })} />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[13.5rem_minmax(0,1fr)]">
        <CategoryRail groups={groups} total={products.length} value={filter.categoryId} onChange={(categoryId) => onFilter({ categoryId })} />
        {/* A new list for each branch, so products ticked at one branch are never changed at another. */}
        <ProductList
          key={branch?.id}
          products={products}
          rows={filterRows(rows, filter, categories)}
          filter={filter}
          onFilter={onFilter}
          branch={branch}
          canSwitch={perms.switchOnline}
          canEdit={perms.edit}
          footnote={footnote}
        />
      </div>

      <FormDialog
        isOpen={adding !== null}
        title={adding === 'saved' ? 'Product added' : 'Add product'}
        description={adding === 'saved' ? 'One step left: iBS prints the receipts, so it needs this item too.' : `Item code: ${nextItemCode(products.map((p) => p.sku))}. Given automatically when you save.`}
        className={adding === 'saved' ? undefined : 'md:max-h-[calc(100dvh-1.5rem)] md:max-w-[min(72rem,calc(100%-2rem))] md:gap-3'}
        keepOpenOnOutsideClick
        onClose={closeAdd}
      >
        <ProductCreate
          categories={categories}
          branches={branches}
          canSwitch={perms.switchOnline}
          onTyped={() => { typed.current = true; }}
          onStep={(step) => {
            typed.current = false;
            setAdding(step);
          }}
          onClose={closeAdd}
          onEdit={perms.edit ? (id) => router.push(`${PRODUCTS_PATH}/${id}`) : undefined}
        />
      </FormDialog>
    </div>
  );
}
