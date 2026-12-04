import { Suspense } from 'react';
import type { Metadata } from 'next';
import { SignInScreen } from '@/components/shopper/auth-screens';

export const metadata: Metadata = { title: 'Sign in' };

export default function SignInPage() {
  return (
    <Suspense>
      <SignInScreen />
    </Suspense>
  );
}
