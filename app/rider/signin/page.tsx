import type { Metadata } from 'next';
import { RiderSignIn } from '@/app/rider/_components/rider-sign-in';

export const metadata: Metadata = { title: 'Sign in' };

export default function RiderSignInPage() {
  return <RiderSignIn />;
}
