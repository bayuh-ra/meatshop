import { Suspense } from 'react';
import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/app/(shop)/reset-password/_components/reset-password-form';

export const metadata: Metadata = { title: 'Reset password' };

export default function ResetPasswordPage() {
  return (
    <main className="max-w-md mx-auto px-4 py-10 md:py-16">
      <h1 className="font-display uppercase tracking-wide text-2xl md:text-3xl font-semibold text-[#2a2322]">Reset password</h1>
      <div className="mt-5">
        <Suspense>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </main>
  );
}
