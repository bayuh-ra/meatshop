'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/components/providers/confirm-provider';

type Props = {
  modules: { id: string; key: string; name: string }[];
  actions: { id: string; key: string; name: string }[];
  permissions: { id: string; moduleId: string; actionId: string }[];
  perms: { create: boolean; delete: boolean };
};

const OSWALD = { fontFamily: 'var(--font-oswald), Oswald, sans-serif' };

export function PermissionsGrid({ modules, actions, permissions, perms }: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const byPair = new Map(permissions.map((p) => [`${p.moduleId}:${p.actionId}`, p.id]));

  const toggle = async (moduleId: string, actionId: string, existingId: string | undefined) => {
    if (existingId && !(await confirm({ title: 'Delete this permission?', description: 'It is also removed from every role that has it.', confirmLabel: 'Delete', destructive: true }))) return;
    const cell = `${moduleId}:${actionId}`;
    setBusy(cell);
    setError('');
    try {
      const res = existingId
        ? await fetch(`/api/admin/permissions/${existingId}`, { method: 'DELETE' })
        : await fetch('/api/admin/permissions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ moduleId, actionId }) });
      if (res.ok) router.refresh();
      else {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        setError(data.message ?? 'Could not change the permission.');
      }
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-w-0">
      <p className="text-xs md:text-sm font-semibold uppercase tracking-[0.12em] text-primary">{permissions.length} permissions</p>
      <h1 className="mt-1 mb-2 text-4xl md:text-5xl font-bold uppercase leading-none text-brand-ink" style={OSWALD}>Permissions</h1>
      <p className="mb-5 max-w-2xl text-sm text-[#5b4f4b]">Tick a cell to create that permission. Unticking deletes it and removes it from every role.</p>
      {error && <p role="alert" className="mb-3 text-sm text-primary-hover">{error}</p>}

      <div className="overflow-x-auto rounded-lg border border-[#e8ddd4] bg-white">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="bg-[#f5f1ec] text-xs uppercase tracking-wide text-[#5b4f4b]">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Module</th>
              {actions.map((a) => <th key={a.id} className="px-3 py-2 text-center font-semibold">{a.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {modules.map((m) => (
              <tr key={m.id} className="border-t border-[#efe7df]">
                <th scope="row" className="px-3 py-2 text-left font-medium text-brand-ink">{m.name}</th>
                {actions.map((a) => {
                  const existing = byPair.get(`${m.id}:${a.id}`);
                  const allowed = existing ? perms.delete : perms.create;
                  return (
                    <td key={a.id} className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={!!existing}
                        disabled={!allowed || busy === `${m.id}:${a.id}`}
                        onChange={() => toggle(m.id, a.id, existing)}
                        aria-label={`${m.name} ${a.name}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
