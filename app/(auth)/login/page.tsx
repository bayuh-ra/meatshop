import { Suspense } from 'react';
import type { Metadata } from 'next';
import { LoginScreen } from '@/components/shopper/auth-screens';

export const metadata: Metadata = { title: 'Login' };

export default function LoginPage() {
  return (
    <Suspense>
      <LoginScreen />
    </Suspense>
  );
}
