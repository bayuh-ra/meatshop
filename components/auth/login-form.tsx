'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { authClient } from '@/lib/auth-client';
import { landingFor } from '@/constants/routes';
import { loginSchema, type LoginInput } from '@/schema/auth';
import { FormError, FormField, PasswordField, SubmitButton, inputCls } from '../forms/fields';

type Variant = 'customer' | 'staff' | 'rider';
const FORGOT: Record<Variant, string> = { customer: '/forgot-password', staff: '/internal/forgot-password', rider: '/rider/forgot-password' };
const LABEL: Record<Variant, string> = { customer: 'Login', staff: 'Staff login', rider: 'Rider login' };

/** Shared by the customer /login, staff /internal/login and rider /rider/login pages. */
export function LoginForm({ variant = 'customer', next = '/' }: { variant?: Variant; next?: string }) {
  const router = useRouter();
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginInput) => {
    setFormError('');
    // No callbackURL: Better Auth would send the browser there after a successful login. The verification
    // link sent to unconfirmed users gets its landing page in lib/auth/verification-email.ts instead.
    const res = await authClient.signIn.email({ email: values.email, password: values.password });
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
    if (variant !== 'customer' && userType === 'customer') {
      await authClient.signOut();
      setFormError(variant === 'rider' ? 'This login is for riders.' : 'This login is for staff.');
      return;
    }
    router.replace(userType === 'customer' ? next : landingFor(variant === 'rider' ? 'rider' : 'staff', next));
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
        <Link href={FORGOT[variant]} className="text-sm font-semibold text-[#c8151d] hover:underline">Forgot password?</Link>
      </div>
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>{LABEL[variant]}</SubmitButton>
    </form>
  );
}
