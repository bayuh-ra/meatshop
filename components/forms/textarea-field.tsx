'use client';

import { Controller, useFormContext, type FieldPath, type FieldValues } from 'react-hook-form';
import { Textarea } from '@/components/ui/textarea';
import { FieldShell, describedBy } from './field-shell';

export type TextareaFieldProps<TValues extends FieldValues = FieldValues> = {
  name: FieldPath<TValues>;
  label?: string;
  description?: string;
  isRequired?: boolean;
  wrapperClassName?: string;
} & Omit<React.ComponentProps<'textarea'>, 'name' | 'defaultValue' | 'value'>;

/** A multi-line text box bound to the surrounding <FormProvider>. */
export function TextareaField<TValues extends FieldValues = FieldValues>({ name, label, description, isRequired, wrapperClassName, ...props }: TextareaFieldProps<TValues>) {
  const { control } = useFormContext<TValues>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FieldShell name={name} label={label} description={description} error={fieldState.error?.message} isRequired={isRequired} className={wrapperClassName}>
          <Textarea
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
