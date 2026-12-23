import type { Metadata } from 'next';
import Link from 'next/link';
import { BadgePercent, MapPin, RotateCcw } from 'lucide-react';
import { listActiveBanners, listHomeCategories, listPopular } from '@/services/shop';
import { currentBranch } from './_lib/branch';
import { Hero } from './_components/hero';
import { BannerCarousel } from './_components/banner-carousel';
import { CategoryGrid } from './_components/category-tile';
import { SoonTile } from './_components/soon-tile';
import { ProductGrid } from './_components/product-card';
import { CategoryPills } from './_components/category-pills';

export const metadata: Metadata = { title: { absolute: 'Jovanne’s Meat Shop — Premium Quality Meats, Digos City' } };

export default async function HomePage() {
  const branch = (await currentBranch())!;
  const [categories, popular, banners] = await Promise.all([
    listHomeCategories(branch.id),
    listPopular(branch.id),
    listActiveBanners(branch.id),
  ]);
  return (
    <div className="flex flex-col gap-3 md:gap-4">
      <Hero />
      <BannerCarousel banners={banners} />
      {categories.length === 0 ? (
        <p className="rounded-xl bg-card p-6 text-center text-sm text-muted-foreground">No products online at {branch.name} yet</p>
      ) : (
        <section aria-label="Shop by category" className="md:mt-2">
          <CategoryGrid categories={categories} />
        </section>
      )}
      <section aria-label="Coming soon" className="grid grid-cols-3 gap-2.5 md:gap-3 xl:gap-4">
        <SoonTile label="Promos" icon={BadgePercent} />
        <SoonTile label="Reorder" icon={RotateCcw} />
        <SoonTile label="Track Order" icon={MapPin} />
      </section>
      {popular.length > 0 && (
        <section className="mt-5 flex flex-col gap-3 md:mt-6 md:gap-4 xl:mt-8">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display! text-2xl font-semibold text-brand-ink md:text-[1.75rem] xl:text-3xl">Popular here</h2>
            <Link href="/categories" className="flex min-h-11 items-center font-semibold text-primary-hover hover:underline">
              See all products
            </Link>
          </div>
          <CategoryPills categories={categories} />
          <ProductGrid products={popular} />
        </section>
      )}
    </div>
  );
}
