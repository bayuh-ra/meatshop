'use client';

import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import type { z } from 'zod';
import { riderSchema } from '@/schema/rider';
import type { RiderBranch, RiderRow } from '@/types/rider';
import { useCreateRider, useUpdateRider } from '@/hooks/use-riders';
import { VEHICLE_LABEL } from '@/components/delivery/helpers';
import { FormDialog } from '@/components/forms/form-dialog';
import { InputField } from '@/components/forms/input-field';
import { SelectField } from '@/components/forms/select-field';
import { LoadingButton } from '@/components/forms/loading-button';
import { applyApiError } from '@/lib/form-errors';

type CreateValues = z.input<typeof riderSchema>;
const vehicleDetailsSchema = riderSchema.pick({ vehicle: true, plateNo: true, phone: true });
type EditValues = z.input<typeof vehicleDetailsSchema>;

const CREATE_FIELDS = ['branchId', 'name', 'username', 'email', 'password', 'vehicle', 'plateNo', 'phone'] as const;
const EDIT_FIELDS = ['vehicle', 'plateNo', 'phone'] as const;

const VEHICLE_OPTIONS = Object.entries(VEHICLE_LABEL).map(([value, label]) => ({ value, label }));

export type RiderFormProps = {
  isOpen: boolean;
  /** null = add a new rider. */
  rider: RiderRow | null;
  branches: RiderBranch[];
  onClose: () => void;
};

/** Add a rider (with their login), or change a rider's phone and vehicle, in a dialog. */
export function RiderForm({ isOpen, rider, branches, onClose }: RiderFormProps) {
  return (
    <FormDialog isOpen={isOpen} title={rider ? `Edit rider: ${rider.name}` : 'Add rider'} onClose={onClose} keepOpenOnOutsideClick>
      {rider ? <EditRider key={rider.id} rider={rider} onClose={onClose} /> : <AddRider branches={branches} onClose={onClose} />}
    </FormDialog>
  );
}

function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

function AddRider({ branches, onClose }: { branches: RiderBranch[]; onClose: () => void }) {
  const create = useCreateRider();
  const [formError, setFormError] = useState('');
  const form = useForm<CreateValues>({
    resolver: zodResolver(riderSchema),
    defaultValues: { branchId: branches.length === 1 ? branches[0].id : '', name: '', username: '', email: '', password: '', vehicle: 'motorcycle', plateNo: '', phone: '' },
  });

  const onSubmit = form.handleSubmit(() => {
    setFormError('');
    const values = form.getValues();
    create.mutate(values, {
      onSuccess: () => {
        toast.success(`${values.name.trim()} added`, { description: 'They can log in after opening the link we emailed them.' });
        onClose();
      },
      onError: (err) => setFormError(applyApiError(err, form.setError, CREATE_FIELDS)),
    });
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <SelectField<CreateValues> name="branchId" label="Branch" isRequired placeholder="Choose a branch" options={branches.map((b) => ({ value: b.id, label: b.name }))} />
        <InputField<CreateValues> name="name" label="Full name" isRequired autoComplete="off" />
        <div className="grid gap-3 sm:grid-cols-2">
          <InputField<CreateValues> name="username" label="Username" isRequired autoComplete="off" autoCapitalize="none" />
          <InputField<CreateValues> name="password" label="Initial password" type="password" isRequired autoComplete="new-password" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <InputField<CreateValues> name="email" label="Email" type="email" isRequired autoComplete="off" autoCapitalize="none" />
          <InputField<CreateValues> name="phone" label="Phone" type="tel" autoComplete="off" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField<CreateValues> name="vehicle" label="Vehicle" options={VEHICLE_OPTIONS} />
          <InputField<CreateValues> name="plateNo" label="Plate no." isRequired autoComplete="off" />
        </div>
        <FormError message={formError} />
        <LoadingButton type="submit" isLoading={create.isPending} loadingText="Saving…" className="w-full">
          Add rider
        </LoadingButton>
      </form>
    </FormProvider>
  );
}

function EditRider({ rider, onClose }: { rider: RiderRow; onClose: () => void }) {
  const update = useUpdateRider();
  const [formError, setFormError] = useState('');
  const form = useForm<EditValues>({ resolver: zodResolver(vehicleDetailsSchema), defaultValues: { vehicle: rider.vehicle, plateNo: rider.plateNo, phone: rider.phone ?? '' } });

  const onSubmit = form.handleSubmit(() => {
    setFormError('');
    update.mutate(
      { id: rider.id, values: form.getValues() },
      { onSuccess: onClose, onError: (err) => setFormError(applyApiError(err, form.setError, EDIT_FIELDS)) },
    );
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <InputField<EditValues> name="phone" label="Phone" type="tel" autoComplete="off" />
        <SelectField<EditValues> name="vehicle" label="Vehicle" options={VEHICLE_OPTIONS} />
        <InputField<EditValues> name="plateNo" label="Plate no." isRequired autoComplete="off" />
        <FormError message={formError} />
        <LoadingButton type="submit" isLoading={update.isPending} loadingText="Saving…" className="w-full">
          Save changes
        </LoadingButton>
      </form>
    </FormProvider>
  );
}
