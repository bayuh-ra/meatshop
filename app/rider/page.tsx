import type { Metadata } from 'next';
import { RiderHome } from '@/app/rider/_components/rider-home';

export const metadata: Metadata = { title: 'Jobs' };

export default function RiderJobsPage() {
  return <RiderHome />;
}
