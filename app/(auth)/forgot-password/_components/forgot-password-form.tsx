'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { authClient } from '@/lib/auth-client';
import { forgotPasswordSchema } from '@/schema/auth';
import { FormError, FormField, SubmitButton, inputCls } from '../../../../components/forms/fields';

type ForgotInput = z.input<typeof forgotPasswordSchema>;
type ForgotOutput = z.output<typeof forgotPasswordSchema>;

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ForgotInput, unknown, ForgotOutput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values: ForgotOutput) => {
    setFormError('');
    const res = await authClient.requestPasswordReset({ email: values.email, redirectTo: '/reset-password' });
    if (res.error?.status === 429) {
      setFormError('Too many attempts. Please wait a while and try again.');
      return;
    }
    // Same message whether or not the email has an account.
    setSent(true);
  };

  if (sent) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-gray-800" role="status">If that email has an account, we sent a reset link.</p>
        <Link href="/signin" className="text-sm font-semibold text-[#c8151d] hover:underline">Back to sign in</Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <FormField label="Email" error={errors.email?.message}>
        <input {...register('email')} type="email" autoComplete="email" autoCapitalize="none" className={inputCls} />
      </FormField>
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>Send reset link</SubmitButton>
    </form>
  );
}
