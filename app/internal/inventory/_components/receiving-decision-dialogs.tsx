'use client';

// Approve (stock is added now) or reject (no stock, a reason is kept) one delivery that waits for approval.

import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import type { ReceivingRow } from '@/types/inventory';
import { rejectReceivingSchema, type RejectReceivingInput } from '@/schema/inventory';
import { useApproveReceiving, useReceiving, useRejectReceiving } from '@/hooks/use-inventory';
import { FormDialog } from '@/components/forms/form-dialog';
import { TextareaField } from '@/components/forms/textarea-field';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { applyApiError } from '@/lib/form-errors';
import { apiMessage, peso } from '@/app/internal/catalog/_components/form-styles';

const FIELDS = ['reason'] as const;
const summary = (r: ReceivingRow) => `${r.supplierName ?? 'No supplier'} · ${r.number} · ${peso(r.totalCents)}.`;

type Props = { row: ReceivingRow | null; onClose: () => void; onDone?: () => void };

export function ApproveDialog({ row, today, onClose, onDone }: Props & { today: string }) {
  return (
    <FormDialog isOpen={!!row} title="Approve and post to stock?" description="" onClose={onClose}>
      {row && <ApproveContent key={row.id} row={row} today={today} onClose={onClose} onDone={onDone} />}
    </FormDialog>
  );
}

function ApproveContent({ row, today, onClose, onDone }: { row: ReceivingRow; today: string; onClose: () => void; onDone?: () => void }) {
  const approve = useApproveReceiving();
  const { data, error: loadError } = useReceiving(row.id);
  const [error, setError] = useState('');
  // Expired lots still go in (they are on the shelf); the approver should know first, so Approve waits for the check.
  const isChecked = data?.id === row.id;
  const expired = isChecked ? data.lines.filter((l) => l.expiryDate < today).length : 0;

  function handleApprove() {
    setError('');
    approve.mutate(row.id, {
      onSuccess: () => {
        toast.success(`${row.number} posted to stock`);
        onClose();
        onDone?.();
      },
      onError: (err) => setError(apiMessage(err)),
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground">
        {summary(row)} Its {row.lineCount === 1 ? 'lot goes' : `${row.lineCount} lots go`} into stock now.
      </p>
      {expired > 0 && (
        <p className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm font-medium text-amber-900">
          <TriangleAlert className="size-5 shrink-0" aria-hidden />
          {expired === 1 ? '1 lot is' : `${expired} lots are`} already expired. {expired === 1 ? 'It goes' : 'They go'} in as expired stock.
        </p>
      )}
      {!isChecked && <p className="text-sm text-muted-foreground">{loadError ? apiMessage(loadError) : 'Checking lots…'}</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2.5">
        <Button variant="outline" className="h-11" onClick={onClose}>
          Cancel
        </Button>
        <LoadingButton
          variant="dark"
          className="h-11"
          isLoading={approve.isPending}
          loadingText="Posting…"
          disabled={!isChecked}
          onClick={handleApprove}
        >
          Approve &amp; post to stock
        </LoadingButton>
      </div>
    </div>
  );
}

export function RejectDialog({ row, onClose, onDone }: Props) {
  return (
    <FormDialog isOpen={!!row} title="Reject this delivery?" onClose={onClose}>
      {row && <RejectContent key={row.id} row={row} onClose={onClose} onDone={onDone} />}
    </FormDialog>
  );
}

function RejectContent({ row, onClose, onDone }: { row: ReceivingRow; onClose: () => void; onDone?: () => void }) {
  const reject = useRejectReceiving();
  const [formError, setFormError] = useState('');
  const form = useForm<RejectReceivingInput>({ resolver: zodResolver(rejectReceivingSchema), defaultValues: { reason: '' } });

  const onSubmit = form.handleSubmit((values) => {
    setFormError('');
    reject.mutate(
      { id: row.id, reason: values.reason },
      {
        onSuccess: () => {
          toast.success(`${row.number} rejected`);
          onClose();
          onDone?.();
        },
        onError: (err) => setFormError(applyApiError(err, form.setError, FIELDS)),
      },
    );
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <p className="text-muted-foreground">{summary(row)} No stock is added. Receive it again if this was a mistake.</p>
        <TextareaField<RejectReceivingInput>
          name="reason"
          label="Reason"
          isRequired
          rows={3}
          maxLength={200}
          placeholder="e.g. 4 kg short, meat too warm on arrival"
        />
        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}
        <div className="flex justify-end gap-2.5">
          <Button type="button" variant="outline" className="h-11" onClick={onClose}>
            Cancel
          </Button>
          <LoadingButton type="submit" variant="destructive" className="h-11" isLoading={reject.isPending} loadingText="Rejecting…">
            Reject delivery
          </LoadingButton>
        </div>
      </form>
    </FormProvider>
  );
}
