import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';

/** Sends a guest to login and back. False for staff, who have no orders of their own. */
export async function customerOrLogin(path: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`);
  return user.userType === 'customer';
}
