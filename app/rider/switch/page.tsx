import type { Metadata } from 'next';
import { RiderSignIn } from '@/app/rider/_components/rider-sign-in';

export const metadata: Metadata = { title: 'Switch rider' };

export default function RiderSignInPage() {
  return <RiderSignIn />;
}
