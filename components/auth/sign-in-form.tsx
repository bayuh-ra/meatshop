'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { authClient } from '@/lib/auth-client';
import { VERIFIED_CALLBACK } from '@/constants/auth';
import { loginSchema, type LoginInput } from '@/schema/auth';
import { FormError, FormField, PasswordField, SubmitButton, inputCls } from '../forms/fields';

/** Shared by the customer /signin page and the staff /login page. */
export function SignInForm({ variant = 'customer', next = '/' }: { variant?: 'customer' | 'staff'; next?: string }) {
  const router = useRouter();
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginInput) => {
    setFormError('');
    // callbackURL is where the fresh verification link lands if the email is not verified yet.
    const res = await authClient.signIn.email({ email: values.email, password: values.password, callbackURL: VERIFIED_CALLBACK });
    if (res.error) {
      const code = (res.error as { code?: string }).code;
      setFormError(
        res.error.status === 429
          ? 'Too many attempts. Please wait a few minutes and try again.'
          : code === 'EMAIL_NOT_VERIFIED'
            ? `Please confirm your email first. We just sent a new link to ${values.email}. Check your inbox and spam folder.`
          : code === 'ACCOUNT_NOT_ACTIVE'
            ? res.error.message ?? 'This account is suspended. Contact your admin.'
            : 'Wrong email or password.',
      );
      return;
    }
    const session = await authClient.getSession();
    const userType = (session.data?.user as { userType?: string } | undefined)?.userType;
    if (variant === 'staff' && userType === 'customer') {
      await authClient.signOut();
      setFormError('This sign-in is for staff.');
      return;
    }
    router.replace(userType === 'customer' ? next : '/dashboard');
    router.refresh();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <FormField label="Email" error={errors.email?.message}>
        <input {...register('email')} type="email" autoComplete="email" autoCapitalize="none" className={inputCls} />
      </FormField>
      <FormField label="Password" error={errors.password?.message}>
        <PasswordField {...register('password')} autoComplete="current-password" />
      </FormField>
      <div className="text-right">
        <Link href="/forgot-password" className="text-sm font-semibold text-[#c8151d] hover:underline">Forgot password?</Link>
      </div>
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>{variant === 'staff' ? 'Staff sign in' : 'Sign in'}</SubmitButton>
    </form>
  );
}
