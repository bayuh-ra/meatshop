'use client';

// Inventory: stock levels, receiving, movements, physical count and transfers of one branch (saved in the database).

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, ClipboardCheck, EyeOff, Layers, List, Truck, type LucideIcon } from 'lucide-react';
import type { InventoryBranch, StockRow } from '@/types/inventory';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { useReceivings } from '@/hooks/use-inventory';
import { cn } from '@/lib/utils';
import { BranchPicker, inventoryHref, type InventoryTab } from './branch-picker';
import { StockTab } from './stock-tab';
import { ReceivingTab } from './receiving-tab';
import { MovementsTab } from './movements-tab';
import { PhysicalCountTab } from './physical-count-tab';
import { TransfersTab } from './transfers-tab';

const TABS: { key: InventoryTab; label: string; icon: LucideIcon }[] = [
  { key: 'stock', label: 'Stock levels', icon: Layers },
  { key: 'receiving', label: 'Receiving', icon: Truck },
  { key: 'movements', label: 'Movements', icon: List },
  { key: 'count', label: 'Physical Count', icon: ClipboardCheck },
  { key: 'transfers', label: 'Transfers', icon: ArrowLeftRight },
];

type Props = {
  branches: InventoryBranch[];
  branchId: string | null;
  initialLevels?: { branchId: string; rows: StockRow[] };
  perms: { create: boolean; update: boolean; approve: boolean };
  tab: string | undefined;
  /** Today in Manila, 'YYYY-MM-DD' (from the server). */
  today: string;
};

export function InventoryManager({ branches, branchId, initialLevels, perms, tab, today }: Props) {
  const [isBlind, setIsBlind] = useState(false);
  const { key: active, label: title } = TABS.find((t) => t.key === tab) ?? TABS[0];
  const branch = branches.find((b) => b.id === branchId) ?? null;
  const navRef = useRef<HTMLElement>(null);

  // On a phone the tabs scroll sideways; bring the open one into view.
  useEffect(() => {
    const nav = navRef.current;
    const tab = nav?.querySelector<HTMLElement>('[aria-current]');
    if (nav && tab) nav.scrollLeft = tab.offsetLeft - nav.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
  }, [active]);

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={`${branch ? branch.name : 'No branch'} · ${active === 'receiving' ? 'Supplier deliveries' : 'Inventory'}`}
        title={title}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <BranchPicker branches={branches} branchId={branchId} tab={active} />
            {active === 'count' && (
              <Button
                variant="outline"
                aria-pressed={isBlind}
                className={cn('h-10', isBlind && 'border-brand-ink bg-brand-ink text-white hover:bg-brand-ink-soft')}
                onClick={() => setIsBlind((v) => !v)}
              >
                <EyeOff /> {isBlind ? 'Blind count is on' : 'Blind count'}
              </Button>
            )}
          </div>
        }
      />

      <nav ref={navRef} aria-label="Inventory sections" className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {TABS.map(({ key, label, icon: Icon }) => (
          <Link
            key={key}
            href={inventoryHref(key, branchId)}
            aria-current={key === active ? 'page' : undefined}
            className={cn(
              'flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm whitespace-nowrap',
              key === active
                ? 'border-primary font-semibold text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="size-4" aria-hidden /> {label}
            {key === 'receiving' && branchId && <WaitingBadge branchId={branchId} />}
          </Link>
        ))}
      </nav>

      {!branchId ? (
        <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">No branches to show.</p>
      ) : active === 'stock' ? (
        <StockTab key={branchId} branchId={branchId} initial={initialLevels} canUpdate={perms.update} today={today} />
      ) : active === 'receiving' ? (
        <ReceivingTab
          key={branchId}
          branchId={branchId}
          branchName={branch?.name ?? ''}
          canCreate={perms.create}
          canApprove={perms.approve}
          today={today}
        />
      ) : active === 'movements' ? (
        <MovementsTab key={branchId} branchId={branchId} today={today} />
      ) : active === 'count' ? (
        <PhysicalCountTab
          key={branchId}
          branchId={branchId}
          canCreate={perms.create}
          canUpdate={perms.update}
          today={today}
          isBlind={isBlind}
        />
      ) : (
        <TransfersTab key={branchId} branchId={branchId} canCreate={perms.create} canUpdate={perms.update} />
      )}
    </div>
  );
}

/** How many deliveries wait for approval. Same query as the Receiving tab, so it costs no extra request there. */
function WaitingBadge({ branchId }: { branchId: string }) {
  const waiting = useReceivings(branchId).data?.awaiting.length ?? 0;
  if (!waiting) return null;
  return (
    <span
      aria-label={`${waiting} waiting for approval`}
      className="ml-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-brand-accent px-1.5 text-xs font-bold text-white"
    >
      {waiting}
    </span>
  );
}
