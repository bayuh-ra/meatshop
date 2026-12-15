'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import type { ProductRow } from '@/types/product';
import { useSetOnline } from '@/hooks/use-products';
import { cn } from '@/lib/utils';
import { apiMessage } from '@/app/internal/catalog/_components/form-styles';

type Props = { product: ProductRow; branch: ProductRow['branches'][number]; disabled: boolean };

/** Shows or hides one product at one branch; saves right away. */
function useOnline({ product, branch }: Omit<Props, 'disabled'>) {
  const setOnline = useSetOnline();
  // Shows the new state at once; dropped when the request settles (the refreshed list takes over, or it rolls back on error).
  const [pending, setPending] = useState<boolean | null>(null);
  return {
    checked: pending ?? branch.isAvailable,
    busy: setOnline.isPending,
    change: (online: boolean) => {
      setPending(online);
      setOnline.mutate(
        { id: product.id, branchId: branch.branchId, online },
        { onError: (err) => toast.error(apiMessage(err)), onSettled: () => setPending(null) },
      );
    },
  };
}

/** The small switch with a label, used on the product's Details. */
export function BranchSwitch({ label, disabled, ...at }: Props & { label: string }) {
  const { checked, busy, change } = useOnline(at);
  return (
    <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <input
        type="checkbox"
        role="switch"
        className="size-4 accent-primary"
        aria-label={`${at.product.name} online at ${at.branch.branchName}`}
        checked={checked}
        disabled={disabled || busy}
        onChange={(e) => change(e.target.checked)}
      />
      {label}
    </label>
  );
}

/** The green "In app" switch in the list. */
export function InAppSwitch({ disabled, ...at }: Props) {
  const { checked, busy, change } = useOnline(at);
  return (
    <span
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors focus-within:ring-2 focus-within:ring-primary/40 focus-within:ring-offset-2',
        checked ? 'bg-emerald-800' : 'bg-stone-300',
        disabled && 'opacity-50',
      )}
    >
      <span className={cn('absolute top-1 left-1 size-5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')} />
      <input
        type="checkbox"
        role="switch"
        className="absolute inset-x-0 -inset-y-2 h-11 w-12 cursor-pointer opacity-0 disabled:cursor-not-allowed"
        aria-label={`${at.product.name} in app at ${at.branch.branchName}`}
        checked={checked}
        disabled={disabled || busy}
        onChange={(e) => change(e.target.checked)}
      />
    </span>
  );
}
