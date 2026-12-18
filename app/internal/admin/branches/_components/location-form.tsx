'use client';

import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { locationSchema } from '@/schema/branch';
import type { BranchRow } from '@/types/branch';
import { useCreateLocation, useUpdateLocation } from '@/hooks/use-branches';
import { FormDialog } from '@/components/forms/form-dialog';
import { InputField } from '@/components/forms/input-field';
import { SelectField } from '@/components/forms/select-field';
import { LoadingButton } from '@/components/forms/loading-button';
import { ApiError } from '@/lib/api-client';
import { applyApiError } from '@/lib/form-errors';

const formSchema = locationSchema.extend({ status: z.enum(['active', 'closed']) });
type Values = z.input<typeof formSchema>;

const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'closed', label: 'Closed' },
];

type Props = {
  isOpen: boolean;
  /** null = add a new location. */
  location: BranchRow | null;
  onClose: () => void;
};

/** Add or edit a location that only holds stock. */
export function LocationForm({ isOpen, location, onClose }: Props) {
  return (
    <FormDialog isOpen={isOpen} title={location ? `Edit ${location.name}` : 'Add location'} onClose={onClose}>
      <LocationFormContent key={location?.id ?? 'new'} location={location} onClose={onClose} />
    </FormDialog>
  );
}

function LocationFormContent({ location, onClose }: Omit<Props, 'isOpen'>) {
  const create = useCreateLocation();
  const update = useUpdateLocation();
  const [formError, setFormError] = useState('');
  const form = useForm<Values>({ resolver: zodResolver(formSchema), defaultValues: { name: location?.name ?? '', status: location?.status === 'closed' ? 'closed' : 'active' } });

  const onSubmit = form.handleSubmit((values) => {
    setFormError('');
    // "This location still has stock" is the server's own sentence, so show it as is.
    const onError = (err: unknown) => setFormError(err instanceof ApiError && err.code === 'IN_USE' ? err.message : applyApiError(err, form.setError, ['name', 'status']));
    if (location) update.mutate({ id: location.id, values }, { onSuccess: onClose, onError });
    else create.mutate({ name: values.name }, { onSuccess: onClose, onError });
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <InputField<Values> name="name" label="Location name" description="e.g. Main warehouse" isRequired autoComplete="off" />
        {location && <SelectField<Values> name="status" label="Status" options={STATUS_OPTIONS} isRequired />}
        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}
        <LoadingButton type="submit" isLoading={create.isPending || update.isPending} loadingText="Saving…" className="w-full">
          {location ? 'Save changes' : 'Add location'}
        </LoadingButton>
      </form>
    </FormProvider>
  );
}
