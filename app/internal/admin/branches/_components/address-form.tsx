'use client';

import { useState } from 'react';
import { FormProvider, useForm, type DefaultValues } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { addressFormSchema, addressSchema, type AddressFormValues } from '@/schema/address';
import type { SavedAddress } from '@/types/address';
import type { BranchRow } from '@/types/branch';
import { useBranchAddress, useSaveBranchAddress } from '@/hooks/use-branch-address';
import { AddressFields, NO_PROVINCE } from '@/components/forms/address-fields';
import { FormDialog } from '@/components/forms/form-dialog';
import { LoadingButton } from '@/components/forms/loading-button';
import { PinField } from '@/components/forms/pin-field';
import { errorMessage } from '@/lib/api-client';
import { applyApiError } from '@/lib/form-errors';

const FIELDS = ['barangayCode', 'postalCode', 'streetAddress', 'landmark', 'pin'] as const;

const toValues = (saved: SavedAddress | null): DefaultValues<AddressFormValues> =>
  saved
    ? { ...saved, provinceCode: saved.provinceCode ?? NO_PROVINCE }
    : { regionCode: '', provinceCode: '', cityCode: '', barangayCode: '', postalCode: '', streetAddress: '', landmark: '' };

type Props = {
  isOpen: boolean;
  branch: BranchRow | null;
  onClose: () => void;
};

/** A branch's address and map pin, in a dialog. */
export function AddressForm({ isOpen, branch, onClose }: Props) {
  return (
    <FormDialog
      isOpen={isOpen}
      title={`Address${branch ? ` · ${branch.name}` : ''}`}
      description="Delivery distances, fees and rider routes are measured from the map pin."
      onClose={onClose}
      keepOpenOnOutsideClick
    >
      {branch && <AddressLoader key={branch.id} branchId={branch.id} onClose={onClose} />}
    </FormDialog>
  );
}

function AddressLoader({ branchId, onClose }: { branchId: string; onClose: () => void }) {
  const { data, error } = useBranchAddress(branchId);
  if (error)
    return (
      <p role="alert" className="text-sm text-destructive">
        {errorMessage(error)}
      </p>
    );
  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return <AddressFormContent branchId={branchId} saved={data} onClose={onClose} />;
}

function AddressFormContent({ branchId, saved, onClose }: { branchId: string; saved: SavedAddress | null; onClose: () => void }) {
  const save = useSaveBranchAddress(branchId);
  const [formError, setFormError] = useState('');
  const form = useForm<AddressFormValues>({ resolver: zodResolver(addressFormSchema), defaultValues: toValues(saved) });

  const onSubmit = form.handleSubmit((values) => {
    setFormError('');
    save.mutate(addressSchema.parse(values), {
      onSuccess: onClose,
      onError: (err) => setFormError(applyApiError(err, form.setError, FIELDS)),
    });
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <AddressFields />
        <PinField hint="Tap the map or drag the pin to the shop's door." icon="🏪" />

        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}

        <LoadingButton type="submit" isLoading={save.isPending} loadingText="Saving…" className="w-full">
          Save address
        </LoadingButton>
      </form>
    </FormProvider>
  );
}
