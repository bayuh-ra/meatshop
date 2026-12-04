'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Trash2 } from 'lucide-react';
import { actionSchema } from '@/src/schemas/access';
import { FormError, FormField, SubmitButton, inputCls } from '@/src/components/auth/fields';

type Row = { id: string; key: string; name: string; description: string | null; isSystem: boolean; _count: { permissions: number } };
type Values = z.input<typeof actionSchema>;

const OSWALD = { fontFamily: 'var(--font-oswald), Oswald, sans-serif' };
const btn = 'h-9 px-3 rounded-lg border border-[#e8ddd4] bg-white text-sm font-medium text-[#2a2322] hover:bg-[#f5f1ec] disabled:opacity-50';
const FIELDS = ['key', 'name', 'description'] as const;

export function ActionsManager({ actions, perms }: { actions: Row[]; perms: { create: boolean; delete: boolean } }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const remove = async (a: Row) => {
    setBusy(a.id);
    setError('');
    try {
      const res = await fetch(`/api/admin/actions/${a.id}`, { method: 'DELETE' });
      if (res.ok) router.refresh();
      else {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        setError(data.message ?? 'Could not delete the action.');
      }
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-w-0">
      <p className="text-xs md:text-sm font-semibold uppercase tracking-[0.12em] text-[#ae754d]">{actions.length} actions</p>
      <h1 className="mt-1 mb-2 text-4xl md:text-5xl font-bold uppercase leading-none text-[#2a2322]" style={OSWALD}>Actions</h1>
      <p className="mb-5 max-w-2xl text-sm text-[#5b4f4b]">A new action only does something where the code checks for it. System actions cannot be deleted.</p>

      {error && <p role="alert" className="mb-3 text-sm text-[#a3111a]">{error}</p>}

      <div className="grid gap-5 lg:grid-cols-[1fr_320px] items-start">
        <div className="overflow-x-auto rounded-lg border border-[#e8ddd4] bg-white">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-[#f5f1ec] text-left text-xs uppercase tracking-wide text-[#5b4f4b]">
              <tr>{['Key', 'Name', 'Permissions', ''].map((h, i) => <th key={i} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {actions.map((a) => (
                <tr key={a.id} className="border-t border-[#efe7df]">
                  <td className="px-3 py-2 font-mono text-[#2a2322]">{a.key}{a.isSystem && <span className="ml-2 rounded-full bg-[#f5f1ec] px-2 py-0.5 font-sans text-xs text-[#5b4f4b]">system</span>}</td>
                  <td className="px-3 py-2">{a.name}</td>
                  <td className="px-3 py-2">{a._count.permissions}</td>
                  <td className="px-3 py-2 text-right">
                    {perms.delete && !a.isSystem && (
                      <button type="button" className={`${btn} text-[#a3111a]`} disabled={busy === a.id || a._count.permissions > 0} title={a._count.permissions > 0 ? 'Used by permissions' : undefined} onClick={() => remove(a)} aria-label={`Delete ${a.name}`}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {actions.length === 0 && <tr><td colSpan={4} className="px-3 py-8 text-center text-[#5b4f4b]">No actions yet.</td></tr>}
            </tbody>
          </table>
        </div>
        {perms.create && <AddActionForm />}
      </div>
    </div>
  );
}

function AddActionForm() {
  const router = useRouter();
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(actionSchema),
    defaultValues: { key: '', name: '', description: '' },
  });

  const onSubmit = async (values: Values) => {
    setFormError('');
    let res: Response;
    let data: { fields?: Record<string, string[]>; message?: string } = {};
    try {
      res = await fetch('/api/admin/actions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(values) });
      data = await res.json().catch(() => ({}));
    } catch {
      return setFormError('Could not reach the server. Check your connection and try again.');
    }
    if (res.status === 201) { reset(); router.refresh(); return; }
    if (data.fields) {
      let mapped = false;
      for (const f of FIELDS) {
        const msg = data.fields[f]?.[0];
        if (msg) { setError(f, { message: msg }); mapped = true; }
      }
      if (mapped) return;
    }
    setFormError(res.status === 403 ? (data.message ?? 'You are not allowed to do that.') : 'Something went wrong. Please try again.');
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3 rounded-lg border border-[#e8ddd4] bg-[#f5f1ec] p-4" noValidate>
      <h2 className="text-xl font-bold uppercase text-[#2a2322]" style={OSWALD}>Add action</h2>
      <FormField label="Key" hint="Lowercase letters, digits and underscores" error={errors.key?.message}><input {...register('key')} autoComplete="off" autoCapitalize="none" className={inputCls} /></FormField>
      <FormField label="Name" error={errors.name?.message}><input {...register('name')} autoComplete="off" className={inputCls} /></FormField>
      <FormField label="Description (optional)" error={errors.description?.message}><input {...register('description')} autoComplete="off" className={inputCls} /></FormField>
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>Add action</SubmitButton>
    </form>
  );
}
