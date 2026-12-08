'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { toast } from 'sonner';
import { profileNameSchema } from '@/schema/platform';
import { changePasswordSchema } from '@/schema/auth';
import { FormError, FormField, PasswordField, SubmitButton, inputCls } from '@/components/forms/fields';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { authClient } from '@/lib/auth-client';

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

type PasswordValues = z.input<typeof changePasswordSchema>;

export function PasswordForm() {
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm<PasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const onSubmit = async (values: PasswordValues) => {
    setFormError('');
    const { error } = await authClient.changePassword({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
      revokeOtherSessions: true,
    });
    if (!error) {
      reset();
      toast.success('Password changed', { description: 'Your other devices were logged out.' });
      return;
    }
    if (error.code === 'INVALID_PASSWORD') return setError('currentPassword', { message: 'Current password is wrong' });
    setFormError(error.message ?? 'Could not change the password. Please try again.');
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <FormField label="Current password" error={errors.currentPassword?.message}>
        <PasswordField {...register('currentPassword')} autoComplete="current-password" />
      </FormField>
      <FormField label="New password" error={errors.newPassword?.message}>
        <PasswordField {...register('newPassword')} autoComplete="new-password" />
      </FormField>
      <FormField label="Confirm new password" error={errors.confirmPassword?.message}>
        <PasswordField {...register('confirmPassword')} autoComplete="new-password" />
      </FormField>
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>Change password</SubmitButton>
    </form>
  );
}
