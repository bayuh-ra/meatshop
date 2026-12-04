import type { Metadata } from 'next';
import { ForgotPasswordForm } from '@/app/(shop)/forgot-password/_components/forgot-password-form';

export const metadata: Metadata = { title: 'Forgot password' };

export default function ForgotPasswordPage() {
  return (
    <main className="max-w-md mx-auto px-4 py-10 md:py-16">
      <h1 className="font-display uppercase tracking-wide text-2xl md:text-3xl font-semibold text-[#2a2322]">Forgot password</h1>
      <p className="text-sm text-gray-600 mt-1">Enter your email and we will send you a link to reset your password.</p>
      <div className="mt-5"><ForgotPasswordForm /></div>
    </main>
  );
}
