import type { Metadata } from 'next';
import { CartScreen } from '@/components/shopper/cart-checkout';

export const metadata: Metadata = { title: 'Shopping cart' };

export default function CartPage() {
  return <CartScreen />;
}
