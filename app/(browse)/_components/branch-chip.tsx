'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Check, ChevronDown, Store, X } from 'lucide-react';
import { toast } from 'sonner';
import type { ShopBranch } from '@/services/shop';

/** "Prices for {branch}" — opens a list of branches (portalled to <body> so it sits above the sticky header and bottom bar); picking one saves the cookie and reloads the data. */
export function BranchChip({ current, branches }: { current: ShopBranch; branches: ShopBranch[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function pick(id: string) {
    if (id === current.id) return setOpen(false);
    setBusy(true);
    const res = await fetch('/api/shop/branch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ branchId: id }),
    });
    setBusy(false);
    if (!res.ok) return void toast.error('That branch is not available right now');
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Prices for ${current.name}`}
        className="flex min-h-12 max-w-full items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-1 text-left text-brand-ink hover:bg-muted"
      >
        <Store className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 max-w-44 leading-tight">
          <span className="block text-xs text-muted-foreground">Prices for </span>
          <span className="block truncate text-sm font-semibold">{current.name}</span>
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:items-center" onClick={() => setOpen(false)}>
            <div
              role="dialog"
              aria-label="Choose a branch"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-t-2xl bg-card p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-brand-ink md:rounded-2xl"
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-semibold">Choose a branch</h2>
                <button type="button" onClick={() => setOpen(false)} aria-label="Close">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ul className="flex flex-col gap-1">
                {branches.map((b) => (
                  <li key={b.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => pick(b.id)}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm hover:bg-muted disabled:opacity-60"
                    >
                      {b.name}
                      {b.id === current.id && <Check className="h-4 w-4 text-primary" aria-hidden />}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
