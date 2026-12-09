import Link from 'next/link';

const TABS = [
  { key: 'products', label: 'Products', href: '/internal/catalog/products' },
  { key: 'categories', label: 'Categories', href: '/internal/catalog/categories' },
  { key: 'cuts', label: 'Cuts & prep options', href: '/internal/catalog/cuts' },
] as const;

/** Products / Categories / Cuts tabs at the top of each catalog screen. */
export function CatalogTabs({ active }: { active: (typeof TABS)[number]['key'] }) {
  return (
    <nav aria-label="Catalog sections" className="mb-4 flex gap-1 border-b border-border">
      {TABS.map((t) => {
        const isActive = t.key === active;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={isActive ? 'page' : undefined}
            className={
              isActive
                ? '-mb-px border-b-2 border-primary px-3 py-2 text-sm font-medium text-foreground'
                : 'px-3 py-2 text-sm text-muted-foreground hover:text-foreground'
            }
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
