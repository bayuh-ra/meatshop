import type { Metadata } from 'next';
import { RiderLogin } from '@/app/rider/_components/rider-login';

export const metadata: Metadata = { title: 'Switch rider' };

export default function RiderSignInPage() {
  return <RiderLogin />;
}
