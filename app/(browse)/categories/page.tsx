import type { Metadata } from 'next';
import { listHomeCategories } from '@/services/shop';
import { currentBranch } from '../_lib/branch';
import { CategoryTile } from '../_components/category-tile';

export const metadata: Metadata = { title: 'Categories' };

export default async function CategoriesPage() {
  const branch = (await currentBranch())!;
  const categories = await listHomeCategories(branch.id);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-brand-ink">Categories</h1>
      {categories.length === 0
        ? <p className="rounded-xl bg-card p-6 text-center text-sm text-muted-foreground">No products online at {branch.name} yet</p>
        : <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">{categories.map((c) => <CategoryTile key={c.id} category={c} />)}</div>}
    </div>
  );
}
