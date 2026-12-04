import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { OrdersScreen } from '@/components/shopper/order-screens';

export const metadata: Metadata = { title: 'My orders' };

export default function MyOrdersPage() {
  return (
    <RequireAuth>
      <OrdersScreen />
    </RequireAuth>
  );
}
