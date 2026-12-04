import type { Metadata } from 'next';
import { CategoriesScreen } from '@/components/shopper/browse-screens';

export const metadata: Metadata = { title: 'Categories' };

export default function CategoriesPage() {
  return <CategoriesScreen />;
}
