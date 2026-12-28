'use client';

import { createContext, useContext } from 'react';
import type { StaffAccess } from '@/lib/rbac/staff-nav';

// The logged-in person's real name, username and role, loaded by StaffGuard or PlatformGuard on the server.
export type Identity = {
  name: string;
  username: string | null;
  roleName: string;
  /** What the staff menu may show. Only StaffGuard sets it. */
  access?: StaffAccess;
};

const IdentityContext = createContext<Identity | null>(null);

export function IdentityProvider({ value, children }: { value: Identity; children: React.ReactNode }) {
  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}

export function useIdentity(): Identity | null {
  return useContext(IdentityContext);
}

export function initialsOf(name: string): string {
  return name.split(' ').filter(Boolean).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}
