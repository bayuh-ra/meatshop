import Link from 'next/link';
import type { ShopProductCard } from '@/services/shop';
import { priceText } from './format';

export function ProductCard({ product }: { product: ShopProductCard }) {
  return (
    <Link href={`/products/${product.id}`}
      className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-sm ring-1 ring-black/5 active:scale-[0.98]">
      <span className="relative flex aspect-square items-center justify-center text-3xl font-bold text-white"
        style={{ backgroundColor: product.categoryColor ?? 'var(--primary)' }}>
        {product.imageUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={product.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
          : product.name.trim().charAt(0).toUpperCase()}
      </span>
      <span className="flex flex-1 flex-col gap-1 p-2.5">
        <span className="line-clamp-2 break-words text-sm font-medium text-brand-ink">{product.name}</span>
        <span className="mt-auto text-sm font-bold text-primary">{priceText(product.priceCents, product.unit)}</span>
      </span>
    </Link>
  );
}

export function ProductGrid({ products }: { products: ShopProductCard[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {products.map((p) => <ProductCard key={p.id} product={p} />)}
    </div>
  );
}
