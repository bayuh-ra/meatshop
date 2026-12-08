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

type Variant = 'customer' | 'staff' | 'rider' | 'platform';
const FORGOT: Record<Variant, string> = { customer: '/forgot-password', staff: '/internal/forgot-password', rider: '/rider/forgot-password', platform: '/platform/forgot-password' };
const LABEL: Record<Variant, string> = { customer: 'Login', staff: 'Staff login', rider: 'Rider login', platform: 'Platform login' };
// Who each login is for. LAP IT's platform account (super_admin) and the shop's accounts never share a login.
const WRONG_LOGIN: Record<Exclude<Variant, 'customer'>, string> = {
  staff: 'This login is for staff.',
  rider: 'This login is for riders.',
  platform: 'This login is for LAP IT only.',
};

/** Shared by the customer /login, staff /internal/login, rider /rider/login and LAP IT /platform/login pages. */
export function LoginForm({ variant = 'customer', next = '/' }: { variant?: Variant; next?: string }) {
  const router = useRouter();
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' },
  });

  const onSubmit = async (values: LoginInput) => {
    setFormError('');
    // No callbackURL: Better Auth would send the browser there after a successful login. The verification
    // link sent to unconfirmed users gets its landing page in lib/auth/verification-email.ts instead.
    const res = await authClient.signIn.username({ username: values.username, password: values.password });
    if (res.error) {
      const code = (res.error as { code?: string }).code;
      setFormError(
        res.error.status === 429
          ? 'Too many attempts. Please wait a few minutes and try again.'
          : code === 'EMAIL_NOT_VERIFIED'
            ? 'Please confirm your email first. We just sent a new link to your email. Check your inbox and spam folder.'
          : code === 'ACCOUNT_NOT_ACTIVE'
            ? res.error.message ?? 'This account is suspended. Contact your admin.'
            : 'Wrong username or password.',
      );
      return;
    }
    const session = await authClient.getSession();
    const userType = (session.data?.user as { userType?: string } | undefined)?.userType;
    const isPlatform = userType === 'super_admin';
    const wrong = variant === 'platform' ? !isPlatform : variant !== 'customer' && (userType === 'customer' || isPlatform);
    if (wrong) {
      await authClient.signOut();
      setFormError(isPlatform ? 'LAP IT accounts log in at /platform/login.' : WRONG_LOGIN[variant as Exclude<Variant, 'customer'>]);
      return;
    }
    router.replace(userType === 'customer' ? next : landingFor(isPlatform ? 'platform' : variant === 'customer' ? 'staff' : variant, next));
    router.refresh();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <FormField label="Username" error={errors.username?.message}>
        <input {...register('username')} type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} className={inputCls} />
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
