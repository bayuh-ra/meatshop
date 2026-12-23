import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { listHomeCategories } from '@/services/shop';
import { currentBranch } from '../../_lib/branch';
import { loadCategory } from '../../_lib/load';
import { CategoryPills } from '../../_components/category-pills';
import { CategoryProducts } from './category-products';

type Props = { params: Promise<{ slug: string }> };


export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await loadCategory((await params).slug);
  return { title: page?.category.name ?? 'Shop' };
}

export default async function CategoryPage({ params }: Props) {
  const page = await loadCategory((await params).slug);
  if (!page || page.products.length === 0) notFound();
  const categories = await listHomeCategories((await currentBranch())!.id);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="line-clamp-2 break-words text-xl font-semibold text-brand-ink">{page.category.name}</h1>
      <CategoryPills categories={categories} current={page.category.slug} />
      <CategoryProducts subcategories={page.subcategories} products={page.products} />
    </div>
  );
}
