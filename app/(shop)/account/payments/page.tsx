import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { PaymentMethodsScreen } from '@/components/shopper/account-pages';

export const metadata: Metadata = { title: 'Payment methods' };

export default function PaymentMethodsPage() {
  return (
    <RequireAuth>
      <PaymentMethodsScreen />
    </RequireAuth>
  );
}
