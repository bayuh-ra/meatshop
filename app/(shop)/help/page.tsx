import type { Metadata } from 'next';
import { HelpScreen } from '@/components/shopper/account-screens';

export const metadata: Metadata = { title: 'Help & contact' };

export default function HelpPage() {
  return <HelpScreen />;
}
