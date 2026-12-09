'use client';

import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { branchSchema } from '@/schema/branch';
import type { BranchRow } from '@/types/branch';
import { useCreateBranch, useUpdateBranch } from '@/hooks/use-branches';
import { FormDialog } from '@/components/forms/form-dialog';
import { InputField } from '@/components/forms/input-field';
import { SelectField } from '@/components/forms/select-field';
import { CheckboxField } from '@/components/forms/checkbox-field';
import { TextareaField } from '@/components/forms/textarea-field';
import { LoadingButton } from '@/components/forms/loading-button';
import { applyApiError } from '@/lib/form-errors';

type Values = z.input<typeof branchSchema>;

const FIELDS = [
  'code',
  'name',
  'phone',
  'email',
  'openingHours',
  'status',
  'deliveryEnabled',
  'pickupEnabled',
  'pickupInstructions',
] as const;

const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused (temporarily not taking orders)' },
  { value: 'closed', label: 'Closed' },
];

const toValues = (branch: BranchRow | null): Values => ({
  code: branch?.code ?? '',
  name: branch?.name ?? '',
  phone: branch?.phone ?? '',
  email: branch?.email ?? '',
  openingHours: branch?.openingHours ?? '',
  status: branch?.status ?? 'active',
  deliveryEnabled: branch?.deliveryEnabled ?? false,
  pickupEnabled: branch?.pickupEnabled ?? false,
  pickupInstructions: branch?.pickupInstructions ?? '',
});

export type BranchFormProps = {
  isOpen: boolean;
  /** null = add a new branch. */
  branch: BranchRow | null;
  onClose: () => void;
};

/** Add or edit a branch in a dialog. */
export function BranchForm({ isOpen, branch, onClose }: BranchFormProps) {
  return (
    <FormDialog isOpen={isOpen} title={branch ? `Edit ${branch.name}` : 'Add branch'} onClose={onClose}>
      {/* key: a fresh form every time a different branch is opened */}
      <BranchFormContent key={branch?.id ?? 'new'} branch={branch} onClose={onClose} />
    </FormDialog>
  );
}

function BranchFormContent({ branch, onClose }: Omit<BranchFormProps, 'isOpen'>) {
  const create = useCreateBranch();
  const update = useUpdateBranch();
  const [formError, setFormError] = useState('');
  const form = useForm<Values>({ resolver: zodResolver(branchSchema), defaultValues: toValues(branch) });
  const isSaving = create.isPending || update.isPending;

  const onSubmit = form.handleSubmit(() => {
    setFormError('');
    // Send what was typed: on edit, an emptied optional field ("") tells the API to clear it.
    const values = form.getValues();
    const onError = (err: unknown) => setFormError(applyApiError(err, form.setError, FIELDS));

    if (branch) update.mutate({ id: branch.id, values }, { onSuccess: onClose, onError });
    else create.mutate(values, { onSuccess: onClose, onError });
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
          <InputField<Values> name="code" label="Code" description="e.g. DGS-1" isRequired autoComplete="off" autoCapitalize="characters" />
          <InputField<Values> name="name" label="Branch name" isRequired autoComplete="off" />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <InputField<Values> name="phone" label="Phone" isRequired autoComplete="off" inputMode="tel" />
          <InputField<Values> name="email" label="Email (optional)" type="email" autoComplete="off" autoCapitalize="none" />
        </div>

        <InputField<Values>
          name="openingHours"
          label="Opening hours (optional)"
          description="e.g. Daily 6:00 AM – 8:00 PM"
          autoComplete="off"
        />
        <SelectField<Values> name="status" label="Status" options={STATUS_OPTIONS} isRequired />

        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <CheckboxField<Values> name="deliveryEnabled" label="Delivery" />
          <CheckboxField<Values> name="pickupEnabled" label="Pickup" />
        </div>

        <TextareaField<Values> name="pickupInstructions" label="Pickup instructions (optional)" rows={2} />

        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}

        <LoadingButton type="submit" isLoading={isSaving} loadingText="Saving…" className="w-full">
          {branch ? 'Save changes' : 'Add branch'}
        </LoadingButton>
      </form>
    </FormProvider>
  );
}
