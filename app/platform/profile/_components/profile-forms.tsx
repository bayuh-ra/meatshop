'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { toast } from 'sonner';
import { profileNameSchema } from '@/schema/platform';
import { FormError, FormField, SubmitButton, inputCls } from '@/components/forms/fields';
import { apiFetch, errorMessage } from '@/lib/api-client';

export function NameForm({ name }: { name: string }) {
  const router = useRouter();
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.input<typeof profileNameSchema>>({
    resolver: zodResolver(profileNameSchema),
    defaultValues: { name },
  });

  const onSubmit = async (values: z.input<typeof profileNameSchema>) => {
    setFormError('');
    try {
      await apiFetch('/api/admin/platform/profile', { method: 'PATCH', body: values });
      toast.success('Name saved');
      router.refresh();
    } catch (err) {
      setFormError(errorMessage(err));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <FormField label="Full name" error={errors.name?.message}><input {...register('name')} autoComplete="name" className={inputCls} /></FormField>
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>Save name</SubmitButton>
    </form>
  );
}
