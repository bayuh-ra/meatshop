import type { Metadata } from 'next';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/session';
import { HOME, LOGIN } from '@/constants/routes';

export const metadata: Metadata = { title: 'Email confirmation' };

// Landing page for the verification link. Better Auth signs the user in on success,
// or redirects here with ?error=TOKEN_EXPIRED / INVALID_TOKEN / USER_NOT_FOUND.
export default async function EmailVerifiedPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = error ? null : await getCurrentUser();
  const isStaff = user && user.userType !== 'customer';

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8 bg-[#f5f1ec]">
      <div className="w-full max-w-[420px] bg-white rounded-2xl border border-[#2a2322]/10 shadow-sm p-6 md:p-8">
        {error ? (
          <>
            <h1 className="text-2xl font-bold uppercase tracking-wide text-[#2a2322]" style={{ fontFamily: 'var(--font-oswald)' }}>Link not valid</h1>
            <p className="text-sm text-[#5b5150] mt-2 mb-5">
              {error === 'TOKEN_EXPIRED' ? 'This link has expired.' : 'This link is not valid or was already used.'} Log in and we will send you a new one.
            </p>
            <div className="flex flex-wrap gap-3 text-sm font-semibold">
              <Link href={LOGIN.customer} className="text-[#c8151d] hover:underline">Customer login</Link>
              <Link href={LOGIN.staff} className="text-[#c8151d] hover:underline">Staff login</Link>
            </div>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold uppercase tracking-wide text-[#2a2322]" style={{ fontFamily: 'var(--font-oswald)' }}>Email confirmed</h1>
            <p className="text-sm text-[#5b5150] mt-2 mb-5">Thank you. Your account is ready.</p>
            <Link
              href={user ? (user.userType === 'super_admin' ? HOME.platform : isStaff ? HOME.staff : '/') : LOGIN.customer}
              className="inline-flex items-center h-10 px-5 rounded-full bg-[#c8151d] hover:bg-[#a3111a] text-white text-sm font-semibold"
            >
              {user ? (isStaff ? 'Go to dashboard' : 'Start shopping') : 'Login'}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
