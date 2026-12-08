import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/app/(auth)/reset-password/_components/reset-password-form';
import { AuthCard } from '@/components/auth/auth-card';
import { LOGIN } from '@/constants/routes';

export const metadata: Metadata = { title: 'Reset password' };

export default function ResetPasswordPage() {
  return (
    <AuthCard title="Reset password">
      <Suspense>
        <ResetPasswordForm loginPath={LOGIN.platform} forgotPath="/platform/forgot-password" />
      </Suspense>
    </AuthCard>
  );
}
