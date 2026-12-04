'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { registerSchema } from '@/schema/auth';
import { FormError, FormField, PasswordField, SubmitButton, inputCls } from '../forms/fields';

type RegisterForm = z.input<typeof registerSchema>;
type RegisterOutput = z.output<typeof registerSchema>;
const FIELDS = ['email', 'password', 'confirmPassword', 'firstName', 'lastName', 'mobile'] as const;

export function SignUpForm({ next = '/' }: { next?: string }) {
  const router = useRouter();
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<RegisterForm, unknown, RegisterOutput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: '', password: '', confirmPassword: '', firstName: '', lastName: '', mobile: '' },
  });

  const onSubmit = async (values: RegisterOutput) => {
    setFormError('');
    let res: Response;
    try {
      res = await fetch('/api/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(values) });
    } catch {
      setFormError('Could not reach the server. Check your connection and try again.');
      return;
    }
    if (res.status === 201) {
      router.replace(next);
      router.refresh();
      return;
    }
    const body = (await res.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string[]> };
    if (res.status === 409) {
      setError('email', { message: 'An account with this email already exists' });
    } else if (res.status === 400 && body.fields) {
      let mapped = false;
      for (const f of FIELDS) {
        const msg = body.fields[f]?.[0];
        if (msg) { setError(f, { message: msg }); mapped = true; }
      }
      if (!mapped) setFormError('Please check your details and try again.');
    } else {
      setFormError('Something went wrong. Please try again.');
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3">
        <FormField label="First name" error={errors.firstName?.message}><input {...register('firstName')} autoComplete="given-name" className={inputCls} /></FormField>
        <FormField label="Last name" error={errors.lastName?.message}><input {...register('lastName')} autoComplete="family-name" className={inputCls} /></FormField>
      </div>
      <FormField label="Email" error={errors.email?.message}>
        <input {...register('email')} type="email" autoComplete="email" autoCapitalize="none" className={inputCls} />
      </FormField>
      <FormField label="Mobile number" hint="We call this number about your order" error={errors.mobile?.message}>
        <input {...register('mobile')} inputMode="tel" autoComplete="tel" placeholder="09XX XXX XXXX" className={inputCls} />
      </FormField>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField label="Password" hint="At least 8 characters" error={errors.password?.message}>
          <PasswordField {...register('password')} autoComplete="new-password" />
        </FormField>
        <FormField label="Confirm password" error={errors.confirmPassword?.message}>
          <PasswordField {...register('confirmPassword')} autoComplete="new-password" />
        </FormField>
      </div>
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>Create account</SubmitButton>
    </form>
  );
}
