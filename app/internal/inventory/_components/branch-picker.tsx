'use client';

// Admins (all branches) pick the branch to work on. Branch staff have one branch, so no picker (its name is in the header).

import { useRouter } from 'next/navigation';
import type { InventoryBranch } from '@/types/inventory';
import { confirmLeave } from '@/lib/leave-guard';
import { cn } from '@/lib/utils';
import { FIELD } from '@/app/internal/catalog/_components/form-styles';

export type InventoryTab = 'stock' | 'receiving' | 'movements' | 'count' | 'transfers';

/** Link to an Inventory tab, keeping the picked branch. */
export const inventoryHref = (tab: InventoryTab, branchId: string | null) =>
  `/internal/inventory?tab=${tab}${branchId ? `&branch=${encodeURIComponent(branchId)}` : ''}`;

type Props = { branches: InventoryBranch[]; branchId: string | null; tab: InventoryTab };

export function BranchPicker({ branches, branchId, tab }: Props) {
  const router = useRouter();
  if (branches.length <= 1) return null;

  async function handlePick(id: string) {
    if (await confirmLeave()) router.push(inventoryHref(tab, id));
  }

  return (
    <label className="flex items-center gap-2 text-sm font-semibold text-foreground">
      Branch
      <select
        aria-label="Branch"
        className={cn(FIELD, 'h-10 w-auto font-normal')}
        value={branchId ?? ''}
        onChange={(e) => void handlePick(e.target.value)}
      >
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
            {b.status === 'paused' ? ' (paused)' : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
