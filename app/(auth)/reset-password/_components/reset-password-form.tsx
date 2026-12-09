'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { authClient } from '@/lib/auth-client';
import { resetPasswordSchema } from '@/schema/auth';
import { LOGIN } from '@/constants/routes';
import { FormError, FormField, PasswordField, SubmitButton } from '../../../../components/forms/fields';

type ResetInput = z.input<typeof resetPasswordSchema>;

const EXPIRED = 'This link has expired or was already used. Request a new one.';

/** Shared by the customer, staff and rider reset-password pages. */
export function ResetPasswordForm({ loginPath = LOGIN.customer, forgotPath = '/forgot-password' }: { loginPath?: string; forgotPath?: string }) {
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const linkInvalid = !token || params.get('error') !== null;
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ResetInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token, password: '', confirmPassword: '' },
  });

  const onSubmit = async (values: ResetInput) => {
    setFormError('');
    const res = await authClient.resetPassword({ newPassword: values.password, token: values.token });
    if (res.error) {
      setFormError(res.error.status === 429 ? 'Too many attempts. Please wait a while and try again.' : EXPIRED);
      return;
    }
    setDone(true);
  };

  if (done) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-gray-800" role="status">Your password has been changed. You can now log in.</p>
        <Link href={loginPath} className="text-sm font-semibold text-[#c8151d] hover:underline">Go to login</Link>
      </div>
    );
  }

  if (linkInvalid) {
    return (
      <div className="space-y-4">
        <FormError message={EXPIRED} />
        <Link href={forgotPath} className="text-sm font-semibold text-[#c8151d] hover:underline">Request a new link</Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <input type="hidden" {...register('token')} />
      <FormField label="New password" error={errors.password?.message}>
        <PasswordField {...register('password')} autoComplete="new-password" />
      </FormField>
      <FormField label="Confirm new password" error={errors.confirmPassword?.message}>
        <PasswordField {...register('confirmPassword')} autoComplete="new-password" />
      </FormField>
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>Change password</SubmitButton>
      {formError === EXPIRED && (
        <Link href={forgotPath} className="block text-center text-sm font-semibold text-[#c8151d] hover:underline">Request a new link</Link>
      )}
    </form>
  );
}
