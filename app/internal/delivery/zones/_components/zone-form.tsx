'use client';

import { useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { deliveryZoneFormSchema, type DeliveryZoneFormOutput, type DeliveryZoneFormValues } from '@/schema/delivery-zone';
import type { DeliveryZoneRow, ZoneBranch } from '@/types/delivery-zone';
import { useCreateDeliveryZone, useUpdateDeliveryZone } from '@/hooks/use-delivery-zones';
import { computeDeliveryFee } from '@/lib/orders/delivery-fee';
import { FormDialog } from '@/components/forms/form-dialog';
import { InputField } from '@/components/forms/input-field';
import { SelectField } from '@/components/forms/select-field';
import { CheckboxField } from '@/components/forms/checkbox-field';
import { LoadingButton } from '@/components/forms/loading-button';
import { applyApiError } from '@/lib/form-errors';
import { money, overlapping, rangeText, suggestedValues, toFormError } from './zone-format';

type Values = DeliveryZoneFormValues;

const FIELDS = ['name', 'fromKm', 'radiusKm', 'feeModel', 'flatFee', 'baseFee', 'perKm', 'minOrder', 'freeAbove', 'etaMins', 'isActive'] as const;

type Props = {
  isOpen: boolean;
  /** null = add a new zone. */
  zone: DeliveryZoneRow | null;
  /** The branch's zones, for the overlap check and suggested values. */
  zones: DeliveryZoneRow[];
  branch: ZoneBranch;
  onClose: () => void;
};

/** Add or edit a delivery zone in a dialog. */
export function ZoneForm({ isOpen, zone, zones, branch, onClose }: Props) {
  return (
    <FormDialog isOpen={isOpen} title={zone ? 'Edit zone' : 'New zone'} onClose={onClose} keepOpenOnOutsideClick>
      {/* key: a fresh form every time a different zone is opened */}
      <ZoneFormContent key={zone?.id ?? 'new'} zone={zone} zones={zones} branch={branch} onClose={onClose} />
    </FormDialog>
  );
}

function ZoneFormContent({ zone, zones, branch, onClose }: Omit<Props, 'isOpen'>) {
  const create = useCreateDeliveryZone();
  const update = useUpdateDeliveryZone();
  const [formError, setFormError] = useState('');
  const form = useForm<Values, unknown, DeliveryZoneFormOutput>({
    resolver: zodResolver(deliveryZoneFormSchema),
    defaultValues: suggestedValues(zone, zones, branch.name),
  });
  const isSaving = create.isPending || update.isPending;
  const watched = useWatch({ control: form.control });
  const parsed = deliveryZoneFormSchema.safeParse(watched);
  const preview = parsed.success ? parsed.data : null;

  const onSubmit = form.handleSubmit((values) => {
    setFormError('');
    const clash = values.isActive ? overlapping(zones, zone?.id, values.fromKm, values.radiusKm) : undefined;
    if (clash) {
      setFormError(`Overlaps ${clash.name} (${rangeText(clash)}). Change the km range or turn that zone off.`);
      return;
    }
    const onError = (err: unknown) => setFormError(applyApiError(toFormError(err), form.setError, FIELDS));
    const onSuccess = () => {
      toast.success(`${values.name} ${zone ? 'saved' : 'added'}`);
      onClose();
    };

    if (zone) update.mutate({ id: zone.id, values }, { onSuccess, onError });
    else create.mutate({ ...values, branchId: branch.id }, { onSuccess, onError });
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <InputField<Values> name="name" label="Zone name" isRequired autoComplete="off" />
        <div className="grid grid-cols-2 gap-3">
          <InputField<Values> name="fromKm" label="From (km)" isRequired inputMode="decimal" />
          <InputField<Values> name="radiusKm" label="To (km)" isRequired inputMode="decimal" />
        </div>
        <SelectField<Values>
          name="feeModel"
          label="Fee type"
          options={[
            { value: 'flat', label: 'Flat fee' },
            { value: 'distance', label: 'Base + per km' },
          ]}
        />
        <div className="grid grid-cols-3 gap-3">
          <InputField<Values> name="flatFee" label="Flat fee (₱)" inputMode="decimal" />
          <InputField<Values> name="baseFee" label="Base fee (₱)" inputMode="decimal" />
          <InputField<Values> name="perKm" label="Per km (₱)" inputMode="decimal" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <InputField<Values> name="minOrder" label="Minimum order (₱)" isRequired inputMode="decimal" />
          <InputField<Values> name="freeAbove" label="Free delivery above (₱)" inputMode="decimal" />
        </div>
        <InputField<Values> name="etaMins" label="Promised ETA (min)" isRequired inputMode="numeric" />
        <CheckboxField<Values> name="isActive" label="Active" />

        {preview && (
          <div className="rounded-xl border border-[#efe4da] bg-[#f7f1ec] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500">Preview</p>
            <ul className="mt-2 space-y-1.5">
              {[preview.fromKm, Math.round((preview.fromKm + preview.radiusKm) * 5) / 10, preview.radiusKm].map((km, i) => (
                <li key={i} className="flex items-center justify-between text-sm">
                  <span className="text-[#5b4f4b]">At {km} km</span>
                  <span className="font-semibold text-[#1d1716] tabular-nums">
                    {/* a zone of its own, without the free-above threshold */}
                    {money(computeDeliveryFee([{ ...preview, id: 'preview', freeAboveCents: null, fromKm: 0, isActive: true }], { distanceKm: km, subtotalCents: 0 }).deliveryFeeCents)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}

        <LoadingButton type="submit" isLoading={isSaving} loadingText="Saving…" className="w-full">
          {zone ? 'Save changes' : 'Add zone'}
        </LoadingButton>
      </form>
    </FormProvider>
  );
}
