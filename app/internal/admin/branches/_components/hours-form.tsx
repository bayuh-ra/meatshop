'use client';

import { useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { openingHoursSchema, WEEKDAYS, type OpeningDay, type OpeningHoursInput } from '@/schema/opening-hours';
import type { BranchRow } from '@/types/branch';
import { useOpeningHours, useSaveOpeningHours } from '@/hooks/use-opening-hours';
import { CheckboxField } from '@/components/forms/checkbox-field';
import { FormDialog } from '@/components/forms/form-dialog';
import { InputField } from '@/components/forms/input-field';
import { LoadingButton } from '@/components/forms/loading-button';
import { errorMessage } from '@/lib/api-client';

/** What an unsaved schedule starts from. */
const DEFAULT_WEEK: OpeningDay[] = WEEKDAYS.map((_, weekday) => ({ weekday, closed: false, open: '08:00', close: '18:00' }));

type Props = {
  isOpen: boolean;
  branch: BranchRow | null;
  onClose: () => void;
};

/** A branch's opening hours for each day of the week, in a dialog. */
export function HoursForm({ isOpen, branch, onClose }: Props) {
  return (
    <FormDialog
      isOpen={isOpen}
      title={`Opening hours${branch ? ` · ${branch.name}` : ''}`}
      description="Order times are offered from these hours (Philippine time)."
      onClose={onClose}
      keepOpenOnOutsideClick
    >
      {branch && <HoursLoader key={branch.id} branchId={branch.id} onClose={onClose} />}
    </FormDialog>
  );
}

function HoursLoader({ branchId, onClose }: { branchId: string; onClose: () => void }) {
  const { data, error } = useOpeningHours(branchId);
  if (error) return <p role="alert" className="text-sm text-destructive">{errorMessage(error)}</p>;
  if (!data) return <p className="text-sm text-gray-400">Loading…</p>;
  return <HoursFields branchId={branchId} saved={data} onClose={onClose} />;
}

function HoursFields({ branchId, saved, onClose }: { branchId: string; saved: OpeningDay[]; onClose: () => void }) {
  const save = useSaveOpeningHours(branchId);
  const [formError, setFormError] = useState('');
  const form = useForm<OpeningHoursInput>({ resolver: zodResolver(openingHoursSchema), defaultValues: { days: saved.length ? saved : DEFAULT_WEEK } });
  const days = useWatch({ control: form.control, name: 'days' });

  const onSubmit = form.handleSubmit((values) => {
    setFormError('');
    save.mutate(values, { onSuccess: onClose, onError: (err) => setFormError(errorMessage(err)) });
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        {!saved.length && <p className="text-sm text-brand-ink">No hours saved yet, so no order times are offered. Check the days below, then save.</p>}
        {WEEKDAYS.map((name, i) => (
          <fieldset key={name} className="grid grid-cols-[6rem_1fr_1fr] items-start gap-2">
            <legend className="sr-only">{name}</legend>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-brand-ink" aria-hidden>{name}</p>
              <CheckboxField<OpeningHoursInput> name={`days.${i}.closed`} label="Closed" />
            </div>
            <InputField<OpeningHoursInput> name={`days.${i}.open`} type="time" aria-label={`${name} opens`} disabled={days[i]?.closed} />
            <InputField<OpeningHoursInput> name={`days.${i}.close`} type="time" aria-label={`${name} closes`} disabled={days[i]?.closed} />
          </fieldset>
        ))}
        <p className="text-xs text-gray-400">A closing time of 12:00 AM means midnight at the end of the day.</p>

        {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}

        <LoadingButton type="submit" isLoading={save.isPending} loadingText="Saving…" className="w-full">
          Save hours
        </LoadingButton>
      </form>
    </FormProvider>
  );
}
