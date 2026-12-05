import type { Metadata } from 'next';
import { SignInForm } from '@/components/auth/sign-in-form';
import { AuthCard } from '@/components/auth/auth-card';

export const metadata: Metadata = { title: 'Rider login' };

// Riders cannot sign up: an admin creates their account (rider is a staff role).
export default async function RiderSignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <AuthCard title="Rider login" sub="For Jovanne’s Meat Shop riders. Ask your branch manager if you have no account.">
      <SignInForm variant="rider" next={next} />
    </AuthCard>
  );
}
