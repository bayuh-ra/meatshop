import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { NotificationSettingsScreen } from '@/components/shopper/account-pages';

export const metadata: Metadata = { title: 'Notifications' };

export default function NotificationsPage() {
  return (
    <RequireAuth>
      <NotificationSettingsScreen />
    </RequireAuth>
  );
}
