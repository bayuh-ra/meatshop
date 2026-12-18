import Link from 'next/link';
import type { ShopCategory } from '@/services/shop';
import { CategoryIcon } from '@/components/category-icon';

/** Red icon over the category name. Name clamps to 2 lines. */
export function CategoryTile({ category }: { category: ShopCategory }) {
  return (
    <Link
      href={`/category/${category.slug}`}
      aria-label={category.name}
      className="flex min-w-0 flex-col items-center gap-2 rounded-xl bg-card px-1.5 pb-3 pt-4 text-center shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md active:scale-[0.98] md:gap-2.5 md:px-3 md:pb-4 md:pt-5"
    >
      <CategoryIcon name={category.name} className="h-10 w-10 text-primary md:h-11 md:w-11 xl:h-12 xl:w-12" />
      <span className="line-clamp-2 w-full break-words text-[15px] font-semibold text-brand-ink md:text-base">{category.name}</span>
    </Link>
  );
}

export function CategoryGrid({ categories }: { categories: ShopCategory[] }) {
  return (
    <div className="grid grid-cols-3 gap-2.5 md:grid-cols-6 md:gap-3 xl:gap-4">
      {categories.map((c) => (
        <CategoryTile key={c.id} category={c} />
      ))}
    </div>
  );
}
