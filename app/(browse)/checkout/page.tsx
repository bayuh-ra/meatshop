import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/session';
import { getCheckoutOptions } from '@/services/checkout';
import { currentBranch } from '../_lib/branch';
import { CheckoutView } from './_components/checkout-view';

export const metadata: Metadata = { title: 'Checkout' };

export default async function CheckoutPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/checkout');
  if (user.userType !== 'customer') {
    return <p className="py-16 text-center text-muted-foreground">Staff accounts cannot check out. Log in with a customer account.</p>;
  }
  const branch = await currentBranch();
  if (!branch) return null;
  // Keyed by branch, so changing it starts the form over.
  return <CheckoutView key={branch.id} options={await getCheckoutOptions(branch.id)} />;
}
