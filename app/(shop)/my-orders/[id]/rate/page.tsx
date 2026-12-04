import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { RateScreen } from '@/components/shopper/order-screens';

export const metadata: Metadata = { title: 'Rate your order' };

export default async function RateRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireAuth>
      <RateScreen orderId={id} />
    </RequireAuth>
  );
}
