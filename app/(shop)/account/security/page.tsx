import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { SecurityScreen } from '@/components/shopper/account-pages';

export const metadata: Metadata = { title: 'Sign-in & security' };

export default function SecurityPage() {
  return (
    <RequireAuth>
      <SecurityScreen />
    </RequireAuth>
  );
}
