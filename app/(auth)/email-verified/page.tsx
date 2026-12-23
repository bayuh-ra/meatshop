import type { Metadata } from 'next';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/session';
import { findIdentity } from '@/prisma/helper/user';
import { HOME, LOGIN, homeFor } from '@/constants/routes';

export const metadata: Metadata = { title: 'Email confirmation' };

// Landing page for the verification link. Better Auth signs the user in on success,
// or redirects here with ?error=TOKEN_EXPIRED / INVALID_TOKEN / USER_NOT_FOUND.
export default async function EmailVerifiedPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const user = error ? null : await getCurrentUser();
  const home = user ? homeFor(user.userType, (await findIdentity(user.id, user.email)).roleName) : LOGIN.customer;
  const label = !user ? 'Login' : home === HOME.rider ? 'Go to rider app' : home === '/' ? 'Start shopping' : 'Go to dashboard';

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8 bg-[#f5f1ec]">
      <div className="w-full max-w-[420px] bg-white rounded-2xl border border-brand-ink/10 shadow-sm p-6 md:p-8">
        {error ? (
          <>
            <h1 className="text-2xl font-bold uppercase tracking-wide text-brand-ink" style={{ fontFamily: 'var(--font-oswald)' }}>Link not valid</h1>
            <p className="text-sm text-[#5b5150] mt-2 mb-5">
              {error === 'TOKEN_EXPIRED' ? 'This link has expired.' : 'This link is not valid or was already used.'} Log in and we will send you a new one.
            </p>
            <div className="flex flex-wrap gap-3 text-sm font-semibold">
              <Link href={LOGIN.customer} className="text-primary hover:underline">Customer login</Link>
              <Link href={LOGIN.staff} className="text-primary hover:underline">Staff login</Link>
            </div>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold uppercase tracking-wide text-brand-ink" style={{ fontFamily: 'var(--font-oswald)' }}>Email confirmed</h1>
            <p className="text-sm text-[#5b5150] mt-2 mb-5">Thank you. Your account is ready.</p>
            <Link
              href={home}
              className="inline-flex items-center h-10 px-5 rounded-full bg-primary hover:bg-primary-hover text-white text-sm font-semibold"
            >
              {label}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
