import type { Metadata } from 'next';
import { HomeScreen } from '@/components/shopper/browse-screens';

export const metadata: Metadata = { title: { absolute: 'Jovanne’s Meat Shop — Premium Quality Meats, Digos City' } };

export default function HomePage() {
  return <HomeScreen />;
}
