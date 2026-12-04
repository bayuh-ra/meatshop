import type { Metadata } from 'next';
import { RiderProfile } from '@/app/rider/_components/rider-profile';

export const metadata: Metadata = { title: 'Profile' };

export default function RiderProfilePage() {
  return <RiderProfile />;
}
