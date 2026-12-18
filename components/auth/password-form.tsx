'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { toast } from 'sonner';
import { FormError, FormField, PasswordField, SubmitButton } from '@/components/forms/fields';
import { authClient } from '@/lib/auth-client';
import { changePasswordSchema } from '@/schema/auth';

type PasswordValues = z.input<typeof changePasswordSchema>;

/** Changes the logged-in user's password and logs out their other devices. */
export function PasswordForm({ onDone }: { onDone?: () => void }) {
  const [formError, setFormError] = useState('');
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PasswordValues>({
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
      onDone?.();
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
