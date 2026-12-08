import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/login-form';
import { AuthCard } from '@/components/auth/auth-card';

export const metadata: Metadata = { title: 'Staff login' };

export default async function StaffSignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <AuthCard title="Staff login" sub="For Jovanne’s Meat Shop staff accounts.">
      <LoginForm variant="staff" next={next} />
    </AuthCard>
  );
}
