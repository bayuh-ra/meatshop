import { redirect } from 'next/navigation';
import { HOME } from '@/constants/routes';

// /internal on its own goes to the staff dashboard.
export default function InternalIndex() {
  redirect(HOME.staff);
}
