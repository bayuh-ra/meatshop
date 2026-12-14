import Link from 'next/link';
import type { ShopCategory } from '@/services/shop';

/** Square tile: the category photo, or its colour with the first letter. Name clamps to 2 lines. */
export function CategoryTile({ category }: { category: ShopCategory }) {
  return (
    <Link href={`/category/${category.slug}`} aria-label={category.name}
      className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl bg-card p-2 text-center shadow-sm ring-1 ring-black/5 active:scale-[0.98]">
      <span className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg text-2xl font-bold text-white"
        style={{ backgroundColor: category.color ?? 'var(--primary)' }}>
        {category.imageUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={category.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
          : category.name.trim().charAt(0).toUpperCase()}
      </span>
      <span className="line-clamp-2 w-full break-words text-xs font-medium text-brand-ink">{category.name}</span>
    </Link>
  );
}
