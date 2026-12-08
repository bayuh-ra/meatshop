import type { Metadata } from 'next';
import { ForgotPasswordForm } from '@/app/(auth)/forgot-password/_components/forgot-password-form';
import { AuthCard } from '@/components/auth/auth-card';
import { LOGIN } from '@/constants/routes';

export const metadata: Metadata = { title: 'Forgot password' };

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Forgot password" sub="Enter your email and we will send you a link to reset your password.">
      <ForgotPasswordForm resetPath="/platform/reset-password" loginPath={LOGIN.platform} />
    </AuthCard>
  );
}
