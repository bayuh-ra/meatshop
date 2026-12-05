import type { Metadata } from 'next';
import { SignInForm } from '@/components/auth/sign-in-form';
import { AuthCard } from '@/components/auth/auth-card';

export const metadata: Metadata = { title: 'Staff login' };

export default async function StaffSignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <AuthCard title="Staff login" sub="For Jovanne’s Meat Shop staff accounts.">
      <SignInForm variant="staff" next={next} />
    </AuthCard>
  );
}
