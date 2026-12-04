import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { PersonalDetailsScreen } from '@/components/shopper/account-pages';

export const metadata: Metadata = { title: 'My account' };

export default function AccountPage() {
  return (
    <RequireAuth>
      <PersonalDetailsScreen />
    </RequireAuth>
  );
}
