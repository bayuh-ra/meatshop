import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { loadProduct } from '../../_lib/load';
import { OrderBox } from './_components/order-box';

type Props = { params: Promise<{ id: string }> };


export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await loadProduct((await params).id);
  return { title: p?.name ?? 'Product' };
}

export default async function ProductPage({ params }: Props) {
  const p = await loadProduct((await params).id);
  if (!p) notFound();
  const main = p.images[0];
  return (
    <article className="flex flex-col gap-4 md:grid md:grid-cols-2 md:gap-8">
      <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-primary text-6xl font-bold text-white">
        {main
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={main.url} alt={main.alt ?? p.name} className="absolute inset-0 h-full w-full object-cover" />
          : p.name.trim().charAt(0).toUpperCase()}
      </div>
      <div className="flex flex-col gap-3">
        <Link href={`/category/${p.category.slug}`} className="text-xs font-medium text-primary">{p.category.name}</Link>
        <h1 className="break-words text-2xl font-semibold text-brand-ink">{p.name}</h1>
        <OrderBox
          product={{ id: p.id, name: p.name, priceCents: p.priceCents, unit: p.unit, soldByWeight: p.soldByWeight, weightChoicesG: p.weightChoicesG, cutOptions: p.cutOptions }}
        />
        {p.size && <p className="text-sm text-muted-foreground">Size: {p.size}</p>}
        {p.description && <p className="whitespace-pre-line text-sm text-brand-ink/80">{p.description}</p>}
        {p.specialDiscountEligible && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4 text-primary" aria-hidden />Senior Citizen / PWD discount eligible</p>
        )}
      </div>
    </article>
  );
}
