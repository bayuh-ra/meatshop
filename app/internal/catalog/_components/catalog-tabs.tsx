import Link from 'next/link';
import { ArrowDownToLine, Network, Package, Slice } from 'lucide-react';
import { cn } from '@/lib/utils';

const TABS = [
  { key: 'products', label: 'Products', href: '/internal/catalog/products', icon: Package },
  { key: 'categories', label: 'Categories', href: '/internal/catalog/categories', icon: Network },
  { key: 'cuts', label: 'Cuts & prep options', href: '/internal/catalog/cuts', icon: Slice },
  { key: 'import', label: 'Import from iBS', href: '/internal/catalog/import', icon: ArrowDownToLine },
] as const;

type Props = {
  active: (typeof TABS)[number]['key'];
  /** The import page is only for people who can add products. */
  canImport: boolean;
};

/** Products / Categories / Cuts / Import tabs under the title of each catalog screen. */
export function CatalogTabs({ active, canImport }: Props) {
  return (
    <nav aria-label="Catalog sections" className="mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border [scrollbar-width:none]">
      {TABS.filter((t) => t.key !== 'import' || canImport).map(({ key, label, href, icon: Icon }) => (
        <Link
          key={key}
          href={href}
          aria-current={key === active ? 'page' : undefined}
          className={cn(
            'inline-flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm sm:px-4',
            key === active ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          <Icon className="size-4" strokeWidth={1.75} aria-hidden /> {label}
        </Link>
      ))}
    </nav>
  );
}
