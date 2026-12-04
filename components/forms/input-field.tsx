'use client';

import { Controller, useFormContext, type FieldPath, type FieldValues } from 'react-hook-form';
import { Input } from '@/components/ui/input';
import { FieldShell, describedBy } from './field-shell';

export type InputFieldProps<TValues extends FieldValues = FieldValues> = {
  name: FieldPath<TValues>;
  label?: string;
  description?: string;
  isRequired?: boolean;
  wrapperClassName?: string;
} & Omit<React.ComponentProps<'input'>, 'name' | 'defaultValue' | 'value'>;

/**
 * A text input bound to the surrounding <FormProvider>.
 * The value stays a string even for type="number": schemas coerce with z.coerce.number(),
 * so clearing the field never puts NaN in the form state.
 */
export function InputField<TValues extends FieldValues = FieldValues>({ name, label, description, isRequired, wrapperClassName, ...props }: InputFieldProps<TValues>) {
  const { control } = useFormContext<TValues>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FieldShell name={name} label={label} description={description} error={fieldState.error?.message} isRequired={isRequired} className={wrapperClassName}>
          <Input
            {...props}
            id={name}
            name={field.name}
            ref={field.ref}
            value={field.value ?? ''}
            onChange={field.onChange}
            onBlur={field.onBlur}
            aria-invalid={Boolean(fieldState.error)}
            aria-describedby={describedBy(name, description, fieldState.error?.message)}
          />
        </FieldShell>
      )}
    />
  );
}
