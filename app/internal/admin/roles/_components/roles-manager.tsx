'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/components/providers/confirm-provider';
import { Pencil, Plus, Trash2 } from 'lucide-react';

type Row = {
  id: string; name: string; description: string | null; scope: string; isSystem: boolean; manageable: boolean;
  _count: { users: number; rolePermissions: number };
};

const OSWALD = { fontFamily: 'var(--font-oswald), Oswald, sans-serif' };
const SCOPE_LABEL: Record<string, string> = { platform: 'Platform', all_branches: 'All branches', own_branch: 'Own branch' };
const btn = 'inline-flex items-center justify-center h-9 px-3 rounded-lg border border-[#e8ddd4] bg-white text-sm font-medium text-brand-ink hover:bg-[#f5f1ec] disabled:opacity-50';

export function RolesManager({ roles, perms }: { roles: Row[]; perms: { create: boolean; update: boolean; delete: boolean } }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const remove = async (r: Row) => {
    if (!(await confirm({ title: `Delete the role “${r.name}”?`, description: 'Staff with this role lose it. This cannot be undone.', confirmLabel: 'Delete', destructive: true }))) return;
    setBusy(r.id);
    setError('');
    try {
      const res = await fetch(`/api/admin/roles/${r.id}`, { method: 'DELETE' });
      if (res.ok) router.refresh();
      else {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        setError(data.message ?? 'Could not delete the role.');
      }
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-w-0">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs md:text-sm font-semibold uppercase tracking-[0.12em] text-primary">{roles.length} roles</p>
          <h1 className="mt-1 text-4xl md:text-5xl font-bold uppercase leading-none text-brand-ink" style={OSWALD}>Roles</h1>
        </div>
        {perms.create && (
          <Link href="/internal/admin/roles/new" className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold">
            <Plus className="w-4 h-4" /> Add role
          </Link>
        )}
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-primary-hover">{error}</p>}

      <div className="overflow-x-auto rounded-lg border border-[#e8ddd4] bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-[#f5f1ec] text-left text-xs uppercase tracking-wide text-[#5b4f4b]">
            <tr>{['Role', 'Scope', 'Permissions', 'Users', ''].map((h, i) => <th key={i} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id} className="border-t border-[#efe7df]">
                <td className="px-3 py-2 font-medium text-brand-ink">{r.name}{r.isSystem && <span className="ml-2 rounded-full bg-[#f5f1ec] px-2 py-0.5 text-xs font-normal text-[#5b4f4b]">system</span>}</td>
                <td className="px-3 py-2">{SCOPE_LABEL[r.scope] ?? r.scope}</td>
                <td className="px-3 py-2">{r._count.rolePermissions}</td>
                <td className="px-3 py-2">{r._count.users}</td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-2">
                    {r.manageable && perms.update && <Link href={`/internal/admin/roles/${r.id}`} className={btn} aria-label={`Edit ${r.name}`}><Pencil className="w-4 h-4" /></Link>}
                    {r.manageable && perms.delete && !r.isSystem && (
                      <button type="button" className={`${btn} text-primary-hover`} disabled={busy === r.id || r._count.users > 0} title={r._count.users > 0 ? 'Assigned to users' : undefined} onClick={() => remove(r)} aria-label={`Delete ${r.name}`}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {roles.length === 0 && <tr><td colSpan={5} className="px-3 py-8 text-center text-[#5b4f4b]">No roles yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
