import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/login-form';
import { AuthCard } from '@/components/auth/auth-card';

export const metadata: Metadata = { title: 'Platform login' };

export default async function PlatformLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <AuthCard title="Platform login" sub="LAP IT Solutions only. Jovanne’s Meat Shop accounts cannot log in here.">
      <LoginForm variant="platform" next={next} />
    </AuthCard>
  );
}
