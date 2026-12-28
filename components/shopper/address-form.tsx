'use client';

import { useState } from 'react';
import { FormProvider, useForm, type DefaultValues } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ADDRESS_LABELS, customerAddressFormSchema, customerAddressSchema, type CustomerAddressFormValues } from '@/schema/customer-address';
import type { SavedCustomerAddress } from '@/types/customer-address';
import { useCreateAddress, useUpdateAddress } from '@/hooks/use-addresses';
import { AddressFields, NO_PROVINCE } from '@/components/forms/address-fields';
import { LoadingButton } from '@/components/forms/loading-button';
import { PinField } from '@/components/forms/pin-field';
import { SelectField } from '@/components/forms/select-field';
import { applyApiError } from '@/lib/form-errors';

const FIELDS = ['label', 'barangayCode', 'postalCode', 'streetAddress', 'landmark', 'pin'] as const;

const toValues = (saved: SavedCustomerAddress | null): DefaultValues<CustomerAddressFormValues> =>
  saved
    ? {
        label: ADDRESS_LABELS.find((l) => l === saved.label) ?? 'Other',
        regionCode: saved.regionCode,
        provinceCode: saved.provinceCode ?? NO_PROVINCE,
        cityCode: saved.cityCode,
        barangayCode: saved.barangayCode,
        postalCode: saved.postalCode,
        streetAddress: saved.streetAddress,
        landmark: saved.landmark,
        pin: saved.pin,
      }
    : { label: 'Home', regionCode: '', provinceCode: '', cityCode: '', barangayCode: '', postalCode: '', streetAddress: '', landmark: '' };

type Props = {
  /** null adds a new address. */
  saved: SavedCustomerAddress | null;
  /** Gets the id of the saved address, so checkout can select it. */
  onSaved: (id: string) => void;
};

/** Add or edit one of the customer's own addresses. */
export function CustomerAddressForm({ saved, onSaved }: Props) {
  const create = useCreateAddress();
  const update = useUpdateAddress();
  const [formError, setFormError] = useState('');
  const form = useForm<CustomerAddressFormValues>({ resolver: zodResolver(customerAddressFormSchema), defaultValues: toValues(saved) });

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError('');
    const input = customerAddressSchema.parse(values);
    try {
      const { id } = saved ? await update.mutateAsync({ id: saved.id, values: input }) : await create.mutateAsync(input);
      onSaved(id);
    } catch (err) {
      setFormError(applyApiError(err, form.setError, FIELDS));
    }
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <SelectField<CustomerAddressFormValues> name="label" label="Label" options={ADDRESS_LABELS.map((l) => ({ value: l, label: l }))} isRequired />
        <AddressFields />
        <PinField hint="Tap the map or drag the pin to your gate." />

        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}

        <LoadingButton type="submit" isLoading={form.formState.isSubmitting} loadingText="Saving…" className="w-full">
          Save address
        </LoadingButton>
      </form>
    </FormProvider>
  );
}
