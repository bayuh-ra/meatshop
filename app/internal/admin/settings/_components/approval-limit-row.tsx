'use client';

// The one Settings row that is saved in the database: the amount over which a delivery waits for approval.

import { useState } from 'react';
import { toast } from 'sonner';
import { useApprovalLimit, useSaveApprovalLimit } from '@/hooks/use-approval-limit';
import { errorMessage } from '@/lib/api-client';
import { limitPeso } from '@/lib/receiving-approval';

type Props = { label: string; isGlobal: boolean };

export function ApprovalLimitRow({ label, isGlobal }: Props) {
  const { data: limitCents, error } = useApprovalLimit();
  const save = useSaveApprovalLimit();
  const pesos = limitCents === undefined ? '' : String(limitCents / 100);
  const [text, setText] = useState(pesos);
  const [synced, setSynced] = useState(pesos);
  // Show the saved amount whenever it loads or changes.
  if (synced !== pesos) {
    setSynced(pesos);
    setText(pesos);
  }

  function handleCommit() {
    if (text.trim() === pesos || save.isPending) return;
    save.mutate(text, {
      onSuccess: (r) => toast.success('Setting saved', { description: `${label}: ${limitPeso(r.limitCents)}` }),
      onError: (err) => {
        setText(pesos);
        toast.error(errorMessage(err));
      },
    });
  }

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-4 sm:gap-4 sm:px-5">
      <div className="min-w-[200px] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-foreground">{label}</p>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
            Whole shop
          </span>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {isGlobal
            ? 'Deliveries over this amount wait for someone with Inventory → Approve before their stock is added.'
            : 'One amount for every branch. Switch to Global to change it.'}
        </p>
        {error && (
          <p role="alert" className="mt-1 text-xs text-destructive">
            {errorMessage(error)}
          </p>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <span className="text-sm text-muted-foreground">₱</span>
        <input
          aria-label={label}
          inputMode="numeric"
          className="h-9 w-28 rounded-md border border-border bg-background px-3 text-right text-sm disabled:opacity-60"
          disabled={!isGlobal || limitCents === undefined || save.isPending}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={handleCommit}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <span className="hidden w-[148px] sm:block" />
      </div>
    </li>
  );
}
