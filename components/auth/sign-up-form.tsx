'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { registerSchema } from '@/schema/auth';
import { FormError, FormField, PasswordField, SubmitButton, inputCls } from '../forms/fields';
import { USERNAME_HINT, USERNAME_TAKEN, useUsernameTaken } from './username-field';

type RegisterForm = z.input<typeof registerSchema>;
type RegisterOutput = z.output<typeof registerSchema>;
const FIELDS = ['email', 'username', 'password', 'confirmPassword', 'firstName', 'lastName', 'mobile'] as const;

export function SignUpForm({ next = '/' }: { next?: string }) {
  const [formError, setFormError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const { register, handleSubmit, setError, control, formState: { errors, isSubmitting } } = useForm<RegisterForm, unknown, RegisterOutput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: '', username: '', password: '', confirmPassword: '', firstName: '', lastName: '', mobile: '' },
  });
  const taken = useUsernameTaken(useWatch({ control, name: 'username' }));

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
      setSentTo(values.email);
      return;
    }
    const body = (await res.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string[]> };
    if (res.status === 409 && body.error === 'USERNAME_TAKEN') {
      setError('username', { message: USERNAME_TAKEN });
    } else if (res.status === 409) {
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

  if (sentTo) {
    return (
      <div className="space-y-3 text-sm text-brand-ink" role="status">
        <p className="text-base font-semibold">Check your email</p>
        <p>We sent a link to <strong>{sentTo}</strong>. Open it to confirm your email, then you can start shopping.</p>
        <p className="text-[#6b5f5b]">No email? Check your spam folder, or <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-primary hover:underline">log in</Link> and we will send a new link.</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3">
        <FormField label="First name" error={errors.firstName?.message}><input {...register('firstName')} autoComplete="given-name" className={inputCls} /></FormField>
        <FormField label="Last name" error={errors.lastName?.message}><input {...register('lastName')} autoComplete="family-name" className={inputCls} /></FormField>
      </div>
      <FormField label="Username" hint={USERNAME_HINT} error={errors.username?.message ?? taken}>
        <input {...register('username')} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="juan.delacruz" className={inputCls} />
      </FormField>
      <FormField label="Email" hint="Only to confirm your account and reset your password" error={errors.email?.message}>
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
      <label className="flex items-start gap-2 text-sm text-brand-ink">
        <input type="checkbox" {...register('acceptedTerms')} className="mt-0.5 h-4 w-4 rounded border-gray-300" />
        <span>
          I agree to the{' '}
          <Link href="/pages/terms" target="_blank" className="font-semibold text-primary hover:underline">Terms of Service</Link>
          {' '}and{' '}
          <Link href="/pages/privacy" target="_blank" className="font-semibold text-primary hover:underline">Privacy Policy</Link>.
        </span>
      </label>
      {errors.acceptedTerms && <p className="text-xs text-primary-hover" role="alert">{errors.acceptedTerms.message}</p>}
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>Create account</SubmitButton>
    </form>
  );
}
