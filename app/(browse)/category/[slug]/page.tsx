import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadCategory } from '../../_lib/load';
import { CategoryProducts } from './category-products';

type Props = { params: Promise<{ slug: string }> };


export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await loadCategory((await params).slug);
  return { title: page?.category.name ?? 'Shop' };
}

export default async function CategoryPage({ params }: Props) {
  const page = await loadCategory((await params).slug);
  if (!page || page.products.length === 0) notFound();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="line-clamp-2 break-words text-xl font-semibold text-brand-ink">{page.category.name}</h1>
      <CategoryProducts subcategories={page.subcategories} products={page.products} />
    </div>
  );
}
