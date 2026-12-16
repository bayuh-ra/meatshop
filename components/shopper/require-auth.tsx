'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useShop } from '@/components/shopper/shared';

/**
 * Protected pages (checkout, my orders, account). Only guests go to /login?next=…; a logged-in
 * customer whose account is loading, or failed to load, stays here.
 */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { accountState, retryAccount, signOut, signingOut } = useShop();
  const router = useRouter();
  const pathname = usePathname() ?? '/';

  useEffect(() => {
    if (accountState !== 'guest' || signingOut.current) return;
    const next = encodeURIComponent(pathname + window.location.search);
    router.replace(`/login?next=${next}`);
  }, [accountState, pathname, router, signingOut]);

  if (accountState === 'ready') return <>{children}</>;
  if (accountState === 'error') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-4 py-24 text-center" role="alert">
        <p className="text-sm text-muted-foreground">We could not load your account. Please try again.</p>
        <div className="flex gap-3">
          <Button onClick={retryAccount}>Try again</Button>
          <Button variant="outline" onClick={signOut}>
            Log out
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex-1 flex items-center justify-center py-24">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-muted-foreground">
          {accountState === 'loading' ? 'Loading your account…' : 'Taking you to the login page…'}
        </p>
      </div>
    </div>
  );
}

/** Only allows a relative path inside this site as the "next" page after login. */
export function safeNext(next: string | null | undefined, fallback = '/') {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return fallback;
  return next;
}
