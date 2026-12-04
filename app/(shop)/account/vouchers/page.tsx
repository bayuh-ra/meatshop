import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { VouchersScreen } from '@/components/shopper/account-screens';

export const metadata: Metadata = { title: 'Vouchers' };

export default function VouchersPage() {
  return (
    <RequireAuth>
      <VouchersScreen />
    </RequireAuth>
  );
}
