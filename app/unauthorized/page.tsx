import type { Metadata } from 'next';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/session';

export const metadata: Metadata = { title: 'No access' };

// Where guards send a signed-in user who may not open a page (customer in a staff area,
// or staff without the permission).
export default async function UnauthorizedPage() {
  const user = await getCurrentUser();
  const isStaff = !!user && user.userType !== 'customer';

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-[#f5f1ec]">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-bold text-[#2a2322]">403 – No access</h1>
        <p className="text-sm text-[#5b5150] mt-2">
          {isStaff ? 'Your role does not have permission to open that page. Ask your admin if you need it.' : 'Your account does not have access to this area.'}
        </p>
        <Link href={user?.userType === 'super_admin' ? '/platform' : isStaff ? '/internal/dashboard' : '/'} className="inline-block mt-5 text-sm font-medium text-[#c8151d] hover:underline">
          {user?.userType === 'super_admin' ? 'Back to the platform' : isStaff ? 'Back to the dashboard' : 'Back to the shop'}
        </Link>
      </div>
    </div>
  );
}
