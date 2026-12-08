'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Panel } from '@/components/common';
import { apiFetch, errorMessage } from '@/lib/api-client';
import { timeAgo } from '@/lib/logic';
import { cn } from '@/lib/utils';
import { initialsOf } from '@/components/rbac/identity';

export type AccountItem = {
  id: string;
  name: string;
  username: string | null;
  email: string;
  status: 'active' | 'suspended' | 'deactivated';
  lastLoginAt: string | null;
  role: { name: string } | null;
};

type Props = {
  title: string;
  rows: AccountItem[];
  /** API base for PATCH {base}/{id} and DELETE {base}/{id}/sessions. */
  base: string;
  /** The logged-in person: their own row gets no buttons. */
  selfId?: string;
  /** Show the Force log-out button. */
  forceLogOut?: boolean;
  empty: string;
};

/** Accounts LAP IT manages from /platform: suspend, reactivate and (optionally) force log-out. */
export function AccountsList({ title, rows, base, selfId, forceLogOut: showForceLogOut, empty }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (id: string, work: () => Promise<unknown>, done: string) => {
    setBusy(id);
    try {
      await work();
      toast.success(done);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const setStatus = (u: AccountItem, status: 'active' | 'suspended') =>
    run(u.id, () => apiFetch(`${base}/${u.id}`, { method: 'PATCH', body: { status } }),
      status === 'suspended' ? `${u.name} suspended and logged out` : `${u.name} reactivated`);

  const forceLogOut = (u: AccountItem) =>
    run(u.id, () => apiFetch(`${base}/${u.id}/sessions`, { method: 'DELETE' }), `${u.name} logged out of all devices`);

  return (
    <Panel title={title} bodyClass="p-0">
      {rows.length === 0 && <p className="text-sm text-gray-400 p-6 text-center">{empty}</p>}
      <ul className="divide-y divide-gray-100">
        {rows.map((u) => {
          const suspended = u.status === 'suspended';
          const deactivated = u.status === 'deactivated';
          const self = u.id === selfId;
          const initials = initialsOf(u.name);
          return (
            <li key={u.id} className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className={cn('w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0', u.status === 'active' ? 'bg-[#c8151d]' : 'bg-gray-400')}>
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="font-medium text-gray-900 truncate">{u.name}{self && <span className="ml-1 text-xs font-normal text-gray-500">(you)</span>}{u.username && <span className="ml-1 text-sm font-normal text-gray-500">@{u.username}</span>}</p>
                  <p className="text-sm text-gray-500 truncate">{u.email}{u.role ? ` · ${u.role.name}` : ''}</p>
                  <p className="text-xs text-gray-400">
                    <span className={cn('font-semibold uppercase', u.status === 'active' ? 'text-emerald-600' : 'text-[#dc2626]')}>{u.status}</span>
                    {' · '}{u.lastLoginAt ? `last login ${timeAgo(u.lastLoginAt)}` : 'never logged in'}
                  </p>
                </div>
              </div>
              {!deactivated && !self && (
                <div className="flex gap-2">
                  {suspended ? (
                    <button disabled={busy === u.id} onClick={() => setStatus(u, 'active')} className="h-9 px-4 rounded-lg bg-[#2a2322] text-white text-sm font-medium hover:bg-[#3d3432] disabled:opacity-40">Reactivate</button>
                  ) : (
                    <button disabled={busy === u.id} onClick={() => setStatus(u, 'suspended')} className="h-9 px-4 rounded-lg border border-[#dc2626] text-[#dc2626] text-sm font-medium hover:bg-red-50 disabled:opacity-40">Suspend</button>
                  )}
                  {showForceLogOut && (
                    <button disabled={busy === u.id || suspended} onClick={() => forceLogOut(u)}
                      className="h-9 px-4 rounded-lg border border-gray-300 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-40">Force log-out</button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
