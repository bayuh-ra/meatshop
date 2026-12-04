import type { Metadata } from 'next';
import { RiderEarnings } from '@/app/rider/_components/rider-earnings';

export const metadata: Metadata = { title: 'Earnings' };

export default function RiderEarningsPage() {
  return <RiderEarnings />;
}
