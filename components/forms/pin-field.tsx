'use client';

import { Controller, useFormContext } from 'react-hook-form';
import type { AddressFormValues } from '@/schema/address';
import { PinPicker } from '@/components/shopper/pin-picker';
import { FieldShell } from './field-shell';

/** The map pin of an address form. It starts empty, so nobody saves a pin they did not place. */
export function PinField({ hint, icon }: { hint?: string; icon?: string }) {
  const { control } = useFormContext<AddressFormValues>();
  return (
    <Controller
      control={control}
      name="pin"
      render={({ field, fieldState }) => (
        <FieldShell name="pin" label="Map pin" error={fieldState.error?.message} isRequired>
          <PinPicker value={field.value ?? null} onChange={field.onChange} hint={hint} icon={icon} className="h-64" />
        </FieldShell>
      )}
    />
  );
}
