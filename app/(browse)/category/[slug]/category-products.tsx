'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import type { ShopCategory, ShopProductCard } from '@/services/shop';
import { ProductGrid } from '../../_components/product-card';

/** Subcategory filter chips ("All" + each subcategory) over the category's products. */
export function CategoryProducts({ subcategories, products }: { subcategories: ShopCategory[]; products: (ShopProductCard & { categoryId: string })[] }) {
  const [sub, setSub] = useState<string | null>(null);
  const shown = sub ? products.filter((p) => p.categoryId === sub) : products;
  const chip = (on: boolean) => cn('shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ring-1', on ? 'bg-primary text-white ring-primary' : 'bg-card text-brand-ink ring-border');
  return (
    <div className="flex flex-col gap-3">
      {subcategories.length > 0 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          <button type="button" className={chip(sub === null)} onClick={() => setSub(null)}>All</button>
          {subcategories.map((s) => <button key={s.id} type="button" className={chip(sub === s.id)} onClick={() => setSub(s.id)}>{s.name}</button>)}
        </div>
      )}
      <ProductGrid products={shown} />
    </div>
  );
}
