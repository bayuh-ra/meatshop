'use client';

import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import { LOGIN } from '@/constants/routes';
import { btn } from './ui';
import { cn } from '@/lib/utils';

/** Ends the real account session (riders may share a phone). */
export function useLogout() {
  const router = useRouter();
  return () => {
    void authClient.signOut().then(() => { router.replace(LOGIN.rider); router.refresh(); });
  };
}

export function LogoutButton({ className }: { className?: string }) {
  const logout = useLogout();
  return (
    <button type="button" onClick={logout} className={cn(btn.secondary, className)}>
      <LogOut className="h-5 w-5" /> Log out
    </button>
  );
}
