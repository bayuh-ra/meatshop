import { redirect } from 'next/navigation';

// The old demo "switch rider" page: each rider now logs in with their own account.
export default function RiderSwitchPage() {
  redirect('/rider');
}
