import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { SavedAddressesScreen } from '@/components/shopper/account-pages';

export const metadata: Metadata = { title: 'Saved addresses' };

export default function AddressesPage() {
  return (
    <RequireAuth>
      <SavedAddressesScreen />
    </RequireAuth>
  );
}
