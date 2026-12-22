import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { pagesOwedByUser } from '@/lib/pages/acceptance';

// Shared gate for the customer-facing layouts. A logged-in customer who owes a page
// re-acceptance (a required page was published at a newer version than they last accepted)
// is sent to /accept. No-op for guests and staff. Call it at the top of a layout, before render.
export async function requireAcceptanceGate(): Promise<void> {
  const user = await getCurrentUser();
  if (user?.userType === 'customer' && (await pagesOwedByUser(user.id)).length > 0) {
    redirect('/accept');
  }
}
