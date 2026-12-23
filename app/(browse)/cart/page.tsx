import type { Metadata } from 'next';
import { currentBranch } from '../_lib/branch';
import { CartView } from './_components/cart-view';

export const metadata: Metadata = { title: 'Shopping cart' };

export default async function CartPage() {
  const branch = await currentBranch();
  // With no branch the layout shows "not open yet" instead.
  return branch ? <CartView branchId={branch.id} branchName={branch.name} /> : null;
}
