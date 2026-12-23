'use client';

import { Controller, useFormContext, type FieldPath, type FieldValues } from 'react-hook-form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { FieldShell, describedBy } from './field-shell';

/** One choice. `value` reaches the form; `label` is what the user reads. */
export type SelectOption = { value: string; label: string; isDisabled?: boolean };

export type SelectFieldProps<TValues extends FieldValues = FieldValues> = {
  name: FieldPath<TValues>;
  options: SelectOption[];
  label?: string;
  description?: string;
  placeholder?: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  wrapperClassName?: string;
  className?: string;
  /** Runs after the user picks, e.g. to empty a field that depends on this one. */
  onPick?: (value: string) => void;
};

/**
 * A closed list of choices bound to the surrounding <FormProvider>.
 * Radix Select cannot hold '' as a value (it means "nothing chosen"), so never use '' as an
 * option value: leave the field undefined and let the placeholder show instead.
 */
export function SelectField<TValues extends FieldValues = FieldValues>({
  name, options, label, description, placeholder = 'Select an option', isRequired, isDisabled, wrapperClassName, className, onPick,
}: SelectFieldProps<TValues>) {
  const { control } = useFormContext<TValues>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FieldShell name={name} label={label} description={description} error={fieldState.error?.message} isRequired={isRequired} className={wrapperClassName}>
          <Select
            value={field.value != null ? String(field.value) : ''}
            onValueChange={(value) => {
              if (!value) return; // Radix sends '' when the options change; it is never a choice
              field.onChange(value);
              onPick?.(value);
            }}
            disabled={isDisabled}
          >
            <SelectTrigger
              id={name}
              ref={field.ref}
              onBlur={field.onBlur}
              className={cn('w-full', className)}
              aria-invalid={Boolean(fieldState.error)}
              aria-describedby={describedBy(name, description, fieldState.error?.message)}
            >
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={o.value} value={o.value} disabled={o.isDisabled}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldShell>
      )}
    />
  );
}
