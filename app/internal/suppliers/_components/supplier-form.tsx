'use client';

import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import type { z } from 'zod';
import { supplierSchema } from '@/schema/supplier';
import type { SupplierRow } from '@/types/supplier';
import { useCreateSupplier, useUpdateSupplier } from '@/hooks/use-suppliers';
import { FormDialog } from '@/components/forms/form-dialog';
import { InputField } from '@/components/forms/input-field';
import { SelectField } from '@/components/forms/select-field';
import { TextareaField } from '@/components/forms/textarea-field';
import { LoadingButton } from '@/components/forms/loading-button';
import { applyApiError } from '@/lib/form-errors';

type Values = z.input<typeof supplierSchema>;

const FIELDS = ['name', 'terms', 'accountNo', 'tin', 'contactPerson', 'phone', 'fax', 'email', 'address', 'note', 'status'] as const;

const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

const toValues = (supplier: SupplierRow | null): Values => ({
  name: supplier?.name ?? '',
  terms: supplier?.terms ?? '',
  accountNo: supplier?.accountNo ?? '',
  tin: supplier?.tin ?? '',
  contactPerson: supplier?.contactPerson ?? '',
  phone: supplier?.phone ?? '',
  fax: supplier?.fax ?? '',
  email: supplier?.email ?? '',
  address: supplier?.address ?? '',
  note: supplier?.note ?? '',
  status: supplier?.status ?? 'active',
});

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export type SupplierFormProps = {
  isOpen: boolean;
  /** null = add a new supplier. */
  supplier: SupplierRow | null;
  onClose: () => void;
};

/** Add or edit a supplier in a dialog. */
export function SupplierForm({ isOpen, supplier, onClose }: SupplierFormProps) {
  return (
    <FormDialog isOpen={isOpen} title={supplier ? 'Edit supplier' : 'Add supplier'} onClose={onClose} className="sm:max-w-2xl">
      {/* key: a fresh form every time a different supplier is opened */}
      <SupplierFormContent key={supplier?.id ?? 'new'} supplier={supplier} onClose={onClose} />
    </FormDialog>
  );
}

function SupplierFormContent({ supplier, onClose }: Omit<SupplierFormProps, 'isOpen'>) {
  const create = useCreateSupplier();
  const update = useUpdateSupplier();
  const [formError, setFormError] = useState('');
  const form = useForm<Values>({ resolver: zodResolver(supplierSchema), defaultValues: toValues(supplier) });
  const isSaving = create.isPending || update.isPending;

  const onSubmit = form.handleSubmit(() => {
    setFormError('');
    // Send what was typed: on edit, an emptied optional field ("") tells the API to clear it.
    const values = form.getValues();
    const onError = (err: unknown) => setFormError(applyApiError(err, form.setError, FIELDS));

    if (supplier) update.mutate({ id: supplier.id, values }, { onSuccess: onClose, onError });
    else
      create.mutate(values, {
        onSuccess: ({ code }) => {
          toast.success(`Supplier ${code} added`);
          onClose();
        },
        onError,
      });
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        {supplier && (
          <p className="text-sm text-muted-foreground">
            Code <span className="font-mono text-foreground">{supplier.code}</span>
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <InputField<Values> name="name" label="Name" isRequired autoComplete="off" />
          <InputField<Values> name="terms" label="Term" autoComplete="off" />
          <InputField<Values> name="accountNo" label="Account No." autoComplete="off" />
          <InputField<Values> name="tin" label="TIN/VAT #" autoComplete="off" />
          <InputField<Values> name="contactPerson" label="Contact" autoComplete="off" />
          <InputField<Values> name="phone" label="Tel No." autoComplete="off" inputMode="tel" />
          <InputField<Values> name="fax" label="Fax" autoComplete="off" />
          <InputField<Values> name="email" label="Email" type="email" autoComplete="off" autoCapitalize="none" />
        </div>

        <TextareaField<Values> name="address" label="Address" rows={2} />
        <TextareaField<Values> name="note" label="Note" rows={2} />
        <SelectField<Values> name="status" label="Status" options={STATUS_OPTIONS} />

        {supplier && (
          <div className="space-y-0.5 text-xs text-muted-foreground">
            <p>
              Created {formatWhen(supplier.createdAt)} by {supplier.createdByName ?? '—'}
            </p>
            <p>
              Modified {formatWhen(supplier.updatedAt)} by {supplier.updatedByName ?? '—'}
            </p>
          </div>
        )}

        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}

        <LoadingButton type="submit" isLoading={isSaving} loadingText="Saving…" className="w-full">
          {supplier ? 'Save changes' : 'Add supplier'}
        </LoadingButton>
      </form>
    </FormProvider>
  );
}
