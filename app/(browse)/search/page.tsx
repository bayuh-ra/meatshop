import type { Metadata } from 'next';
import { searchProducts } from '@/services/shop';
import { shopSearchSchema } from '@/schema/shop';
import { currentBranch } from '../_lib/branch';
import { ProductGrid } from '../_components/product-card';

export const metadata: Metadata = { title: 'Search' };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q;
  const parsed = shopSearchSchema.safeParse({ q: Array.isArray(raw) ? raw[0] : raw });
  const q = parsed.success ? parsed.data.q : '';
  const branch = (await currentBranch())!;
  const results = q ? await searchProducts(branch.id, q) : [];
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-brand-ink">{q ? `Results for “${q}”` : 'Search'}</h1>
      {!q && <p className="text-sm text-muted-foreground">Type a product name or code in the search bar.</p>}
      {q && results.length === 0 && <p className="rounded-xl bg-card p-6 text-center text-sm text-muted-foreground">No products found at {branch.name}</p>}
      {results.length > 0 && <ProductGrid products={results} />}
    </div>
  );
}
