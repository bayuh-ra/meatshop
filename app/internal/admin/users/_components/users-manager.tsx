'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Pencil, Plus, X } from 'lucide-react';
import { UserForm, type BranchOption, type RoleOption } from './user-form';

type Row = {
  id: string; email: string; name: string; userType: string; status: 'active' | 'suspended' | 'deactivated';
  /** Suspended from /platform: only LAP IT can change the status. */
  suspendedByPlatform: boolean;
  roleId: string | null; branchId: string | null; role: { name: string } | null; branch: { name: string } | null;
};
type Props = {
  actor: { id: string; userType: string; branchId: string | null };
  users: Row[];
  roles: RoleOption[];
  branches: BranchOption[];
  perms: { create: boolean; update: boolean; delete: boolean };
};

const OSWALD = { fontFamily: 'var(--font-oswald), Oswald, sans-serif' };
const TYPE_LABEL: Record<string, string> = { super_admin: 'Super admin', admin: 'Admin', branch_staff: 'Branch staff' };
const STATUS_CLS: Record<string, string> = {
  active: 'bg-green-100 text-green-800', suspended: 'bg-amber-100 text-amber-800', deactivated: 'bg-gray-200 text-gray-700',
};
const btn = 'h-9 px-3 rounded-lg border border-[#e8ddd4] bg-white text-sm font-medium text-brand-ink hover:bg-[#f5f1ec] disabled:opacity-50';

export function UsersManager({ actor, users, roles, branches, perms }: Props) {
  const router = useRouter();
  const [drawer, setDrawer] = useState<{ mode: 'add' } | { mode: 'edit'; user: Row } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const branchLocked = actor.userType === 'branch_staff';

  const changeStatus = async (u: Row, status: 'active' | 'suspended' | 'deactivated') => {
    setBusy(u.id);
    setError('');
    try {
      const res = status === 'deactivated'
        ? await fetch(`/api/admin/users/${u.id}`, { method: 'DELETE' })
        : await fetch(`/api/admin/users/${u.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }) });
      if (!res.ok) setError('Could not change the status. You may not have permission.');
      else router.refresh();
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  const close = () => setDrawer(null);

  return (
    <div className="min-w-0">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs md:text-sm font-semibold uppercase tracking-[0.12em] text-primary">{users.length} internal {users.length === 1 ? 'user' : 'users'}</p>
          <h1 className="mt-1 text-4xl md:text-5xl font-bold uppercase leading-none text-brand-ink" style={OSWALD}>Users</h1>
        </div>
        {perms.create && (
          <button type="button" onClick={() => setDrawer({ mode: 'add' })} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold">
            <Plus className="w-4 h-4" /> Add user
          </button>
        )}
      </div>

      {error && <p role="alert" className="mb-3 text-sm text-primary-hover">{error}</p>}

      <div className="overflow-x-auto rounded-lg border border-[#e8ddd4] bg-white">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-[#f5f1ec] text-left text-xs uppercase tracking-wide text-[#5b4f4b]">
            <tr>{['Name', 'Email', 'Type', 'Role', 'Branch', 'Status', ''].map((h, i) => <th key={i} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const self = u.id === actor.id;
              const locked = u.userType === 'super_admin';
              const editable = perms.update && !locked;
              const canChangeStatus = editable && !self && !u.suspendedByPlatform;
              return (
                <tr key={u.id} className="border-t border-[#efe7df]">
                  <td className="px-3 py-2 font-medium text-brand-ink">{u.name}{self && <span className="ml-1 text-xs text-[#5b4f4b]">(you)</span>}</td>
                  <td className="px-3 py-2 text-[#5b4f4b]">{u.email}</td>
                  <td className="px-3 py-2">{TYPE_LABEL[u.userType] ?? u.userType}</td>
                  <td className="px-3 py-2">{u.role?.name ?? '—'}</td>
                  <td className="px-3 py-2">{u.branch?.name ?? (u.userType === 'branch_staff' ? '—' : 'All branches')}</td>
                  <td className="px-3 py-2"><span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_CLS[u.status]}`}>{u.status}</span>
                    {u.suspendedByPlatform && <span className="block text-[11px] text-primary-hover mt-0.5">by LAP IT</span>}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-2">
                      {editable && <button type="button" className={btn} onClick={() => setDrawer({ mode: 'edit', user: u })} aria-label={`Edit ${u.name}`}><Pencil className="w-4 h-4" /></button>}
                      {canChangeStatus && u.status === 'active' && <button type="button" className={btn} disabled={busy === u.id} onClick={() => changeStatus(u, 'suspended')}>Suspend</button>}
                      {canChangeStatus && u.status !== 'active' && (u.status === 'suspended' || perms.delete) && <button type="button" className={btn} disabled={busy === u.id} onClick={() => changeStatus(u, 'active')}>Reactivate</button>}
                      {perms.delete && !locked && !self && !u.suspendedByPlatform && u.status !== 'deactivated' && <button type="button" className={`${btn} text-primary-hover`} disabled={busy === u.id} onClick={() => changeStatus(u, 'deactivated')}>Deactivate</button>}
                    </div>
                  </td>
                </tr>
              );
            })}
            {users.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-[#5b4f4b]">No users yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={close}>
          <aside role="dialog" aria-modal="true" aria-label={drawer.mode === 'add' ? 'Add user' : 'Edit user'} onClick={(e) => e.stopPropagation()} className="h-full w-full max-w-md overflow-y-auto bg-[#f5f1ec] p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-2xl font-bold uppercase text-brand-ink" style={OSWALD}>{drawer.mode === 'add' ? 'Add user' : 'Edit user'}</h2>
              <button type="button" onClick={close} aria-label="Close" className="h-9 w-9 flex items-center justify-center rounded-lg hover:bg-white"><X className="w-5 h-5" /></button>
            </div>
            <UserForm
              key={drawer.mode === 'edit' ? drawer.user.id : 'add'}
              user={drawer.mode === 'edit' ? drawer.user : undefined}
              self={drawer.mode === 'edit' && drawer.user.id === actor.id}
              roles={roles}
              branches={branches}
              branchLocked={branchLocked}
              onDone={close}
            />
          </aside>
        </div>
      )}
    </div>
  );
}
