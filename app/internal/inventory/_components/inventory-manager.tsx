'use client';

// Inventory: stock levels, receiving, movements, physical count and transfers of one branch (saved in the database).

import Link from 'next/link';
import type { InventoryBranch, StockRow } from '@/types/inventory';
import { PageHeader } from '@/components/page-header';
import { BranchPicker, inventoryHref, type InventoryTab } from './branch-picker';
import { StockTab } from './stock-tab';
import { ReceivingTab } from './receiving-tab';
import { MovementsTab } from './movements-tab';
import { PhysicalCountTab } from './physical-count-tab';
import { TransfersTab } from './transfers-tab';

const TABS: { key: InventoryTab; label: string }[] = [
  { key: 'stock', label: 'Stock levels' },
  { key: 'receiving', label: 'Receiving' },
  { key: 'movements', label: 'Movements' },
  { key: 'count', label: 'Physical Count' },
  { key: 'transfers', label: 'Transfers' },
];

type Props = {
  branches: InventoryBranch[];
  branchId: string | null;
  initialLevels?: { branchId: string; rows: StockRow[] };
  perms: { create: boolean; update: boolean };
  tab: string | undefined;
  /** Today in Manila, 'YYYY-MM-DD' (from the server). */
  today: string;
};

export function InventoryManager({ branches, branchId, initialLevels, perms, tab, today }: Props) {
  const active = TABS.find((t) => t.key === tab)?.key ?? 'stock';
  const branch = branches.find((b) => b.id === branchId) ?? null;

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={branch ? branch.name : 'No branch'}
        title="Inventory"
        description="Stock per branch or location, counted from batches. Expired stock is not counted as on hand."
        action={<BranchPicker branches={branches} branchId={branchId} tab={active} />}
      />

      <nav aria-label="Inventory sections" className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={inventoryHref(t.key, branchId)}
            aria-current={t.key === active ? 'page' : undefined}
            className={
              t.key === active
                ? '-mb-px border-b-2 border-primary px-3 py-2 text-sm font-medium whitespace-nowrap text-foreground'
                : 'px-3 py-2 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground'
            }
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {!branchId ? (
        <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">No branches to show.</p>
      ) : active === 'stock' ? (
        <StockTab key={branchId} branchId={branchId} initial={initialLevels} canUpdate={perms.update} today={today} />
      ) : active === 'receiving' ? (
        <ReceivingTab key={branchId} branchId={branchId} canCreate={perms.create} today={today} />
      ) : active === 'movements' ? (
        <MovementsTab key={branchId} branchId={branchId} today={today} />
      ) : active === 'count' ? (
        <PhysicalCountTab key={branchId} branchId={branchId} canCreate={perms.create} canUpdate={perms.update} today={today} />
      ) : (
        <TransfersTab key={branchId} branchId={branchId} canCreate={perms.create} canUpdate={perms.update} />
      )}
    </div>
  );
}
