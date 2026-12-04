import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { ReceiptScreen } from '@/components/shopper/order-screens';

export const metadata: Metadata = { title: 'Receipt' };

export default async function ReceiptRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireAuth>
      <ReceiptScreen orderId={id} />
    </RequireAuth>
  );
}
