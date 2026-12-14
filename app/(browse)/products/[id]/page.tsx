import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { peso } from '@/lib/logic';
import { loadProduct } from '../../_lib/load';
import { gramsText, priceText } from '../../_components/format';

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
      <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl text-6xl font-bold text-white"
        style={{ backgroundColor: p.categoryColor ?? 'var(--primary)' }}>
        {main
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={main.url} alt={main.alt ?? p.name} className="absolute inset-0 h-full w-full object-cover" />
          : p.name.trim().charAt(0).toUpperCase()}
      </div>
      <div className="flex flex-col gap-3">
        <Link href={`/category/${p.category.slug}`} className="text-xs font-medium text-primary">{p.category.name}</Link>
        <h1 className="break-words text-2xl font-semibold text-brand-ink">{p.name}</h1>
        <p className="text-xl font-bold text-primary">{priceText(p.priceCents, p.unit)}</p>
        {p.size && <p className="text-sm text-muted-foreground">Size: {p.size}</p>}
        {p.description && <p className="whitespace-pre-line text-sm text-brand-ink/80">{p.description}</p>}
        {p.soldByWeight && p.weightChoicesG.length > 0 && (
          <section>
            <h2 className="mb-1.5 text-sm font-semibold text-brand-ink">Weights</h2>
            <ul className="flex flex-wrap gap-2">{p.weightChoicesG.map((g) => <li key={g} className="rounded-full bg-card px-3 py-1 text-xs ring-1 ring-border">{gramsText(g)}</li>)}</ul>
          </section>
        )}
        {p.cutOptions.length > 0 && (
          <section>
            <h2 className="mb-1.5 text-sm font-semibold text-brand-ink">Cut options</h2>
            <ul className="flex flex-col gap-1 text-sm text-brand-ink/80">
              {p.cutOptions.map((c) => <li key={c.id}>{c.name}{c.feeCents > 0 ? ` · +${peso(c.feeCents / 100)}` : ' · free'}</li>)}
            </ul>
          </section>
        )}
        {p.specialDiscountEligible && (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4 text-primary" aria-hidden />Senior Citizen / PWD discount eligible</p>
        )}
        <button type="button" disabled className="mt-2 h-12 rounded-full bg-primary text-sm font-semibold text-white opacity-60">
          Online ordering opens soon
        </button>
      </div>
    </article>
  );
}
