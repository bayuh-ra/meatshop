import type { Metadata } from 'next';
import { RotateCcw, MapPin, Percent } from 'lucide-react';
import { listHomeCategories, listPopular } from '@/services/shop';
import { currentBranch } from './_lib/branch';
import { Hero } from './_components/hero';
import { CategoryTile } from './_components/category-tile';
import { SoonTile } from './_components/soon-tile';
import { ProductGrid } from './_components/product-card';

export const metadata: Metadata = { title: { absolute: 'Jovanne’s Meat Shop — Premium Quality Meats, Digos City' } };

export default async function HomePage() {
  const branch = (await currentBranch())!;
  const [categories, popular] = await Promise.all([listHomeCategories(branch.id), listPopular(branch.id)]);
  return (
    <div className="flex flex-col gap-5">
      <Hero imageUrl={popular.find((p) => p.imageUrl)?.imageUrl ?? null} />
      {categories.length === 0 ? (
        <p className="rounded-xl bg-card p-6 text-center text-sm text-muted-foreground">No products online at {branch.name} yet</p>
      ) : null}
      <section aria-label="Shop by category" className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {categories.map((c) => <CategoryTile key={c.id} category={c} />)}
        <SoonTile label="Promos" icon={Percent} />
        <SoonTile label="Reorder" icon={RotateCcw} />
        <SoonTile label="Track Order" icon={MapPin} />
      </section>
      {popular.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-brand-ink">Popular here</h2>
          <ProductGrid products={popular} />
        </section>
      )}
    </div>
  );
}
