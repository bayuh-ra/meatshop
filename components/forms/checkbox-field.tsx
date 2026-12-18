'use client';

import { Controller, useFormContext, type FieldPath, type FieldValues } from 'react-hook-form';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { describedBy } from './field-shell';

export type CheckboxFieldProps<TValues extends FieldValues = FieldValues> = {
  name: FieldPath<TValues>;
  label: string;
  description?: string;
  isDisabled?: boolean;
};

/** A yes/no box bound to the surrounding <FormProvider>; the label sits beside it. */
export function CheckboxField<TValues extends FieldValues = FieldValues>({ name, label, description, isDisabled }: CheckboxFieldProps<TValues>) {
  const { control } = useFormContext<TValues>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Checkbox
              id={name}
              ref={field.ref}
              checked={Boolean(field.value)}
              onCheckedChange={(v) => field.onChange(v === true)}
              onBlur={field.onBlur}
              disabled={isDisabled}
              aria-invalid={Boolean(fieldState.error)}
              aria-describedby={describedBy(name, description, fieldState.error?.message)}
            />
            <Label htmlFor={name} className="text-sm text-brand-ink">{label}</Label>
          </div>
          {description && !fieldState.error && <p id={`${name}-description`} className="text-[11px] text-gray-400">{description}</p>}
          {fieldState.error && <p id={`${name}-error`} role="alert" className="text-xs text-primary-hover">{fieldState.error.message}</p>}
        </div>
      )}
    />
  );
}
