import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { CheckoutScreen } from '@/components/shopper/cart-checkout';

export const metadata: Metadata = { title: 'Checkout' };

export default function CheckoutPage() {
  return (
    <RequireAuth>
      <CheckoutScreen />
    </RequireAuth>
  );
}
