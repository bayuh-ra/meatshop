'use client';

// Price Lists: per-branch prices, bulk change with preview, and the changed-prices list (saved in the database).

import Link from 'next/link';
import type { CategoryRow } from '@/types/category';
import type { PriceGrid } from '@/types/pricing';
import { usePriceGrid } from '@/hooks/use-pricing';
import { PageHeader } from '@/components/page-header';
import { PricesTab } from './prices-tab';
import { BulkTab } from './bulk-tab';
import { HistoryTab } from './history-tab';

export type PricingTab = 'prices' | 'bulk' | 'history';

const TABS: { key: PricingTab; label: string; needsUpdate?: boolean }[] = [
  { key: 'prices', label: 'Prices' },
  { key: 'bulk', label: 'Bulk change', needsUpdate: true },
  { key: 'history', label: 'Changed prices' },
];

type Props = {
  grid: PriceGrid;
  categories: CategoryRow[];
  perms: { update: boolean };
  tab: string | undefined;
  /** Today in Manila, 'YYYY-MM-DD' (from the server, so the default date range matches the shop's day). */
  today: string;
};

export function PricingManager({ grid: initial, categories, perms, tab, today }: Props) {
  const { data: grid = initial } = usePriceGrid(initial);
  const tabs = TABS.filter((t) => !t.needsUpdate || perms.update);
  const active = tabs.find((t) => t.key === tab)?.key ?? 'prices';

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={`${grid.rows.length.toLocaleString()} products · ${grid.branches.length} ${grid.branches.length === 1 ? 'branch' : 'branches'}`}
        title="Price Lists"
        description="Prices are set here, per branch. The iBS POS only prints receipts, so retype each change into iBS (see Changed prices)."
      />

      <nav aria-label="Price list sections" className="mb-4 flex gap-1 border-b border-border">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/internal/catalog/pricing?tab=${t.key}`}
            aria-current={t.key === active ? 'page' : undefined}
            className={
              t.key === active
                ? '-mb-px border-b-2 border-primary px-3 py-2 text-sm font-medium text-foreground'
                : 'px-3 py-2 text-sm text-muted-foreground hover:text-foreground'
            }
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {active === 'prices' && <PricesTab grid={grid} categories={categories} canEdit={perms.update} />}
      {active === 'bulk' && <BulkTab branches={grid.branches} categories={categories} />}
      {active === 'history' && <HistoryTab branches={grid.branches} today={today} />}
    </div>
  );
}
