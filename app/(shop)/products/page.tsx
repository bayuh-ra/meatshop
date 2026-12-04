import type { Metadata } from 'next';
import { AllProductsScreen } from '@/components/shopper/browse-screens';

export const metadata: Metadata = { title: 'All products' };

export default function AllProductsPage() {
  return <AllProductsScreen />;
}
