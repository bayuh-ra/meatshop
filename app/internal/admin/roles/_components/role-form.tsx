'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { roleSchema, systemRoleEditSchema } from '@/schema/access';
import { FormError, FormField, SubmitButton, inputCls } from '@/components/forms/fields';

type Values = z.input<typeof roleSchema>;
type Props = {
  role: { id: string; name: string; description: string | null; scope: Values['scope']; isSystem: boolean; permissionIds: string[] } | null;
  modules: { id: string; key: string; name: string }[];
  actions: { id: string; key: string; name: string }[];
  permissions: { id: string; moduleId: string; actionId: string }[];
  /** Permissions this actor may newly tick. */
  grantableIds: string[];
  /** Permissions this actor may neither tick nor untick (theme, unless platform admin). */
  lockedIds: string[];
  scopes: Values['scope'][];
};

const OSWALD = { fontFamily: 'var(--font-oswald), Oswald, sans-serif' };
const SCOPE_LABEL: Record<string, string> = { platform: 'Platform', all_branches: 'All branches', own_branch: 'Own branch' };
const FIELDS = ['name', 'description', 'scope', 'permissionIds'] as const;

export function RoleForm({ role, modules, actions, permissions, grantableIds, lockedIds, scopes }: Props) {
  const router = useRouter();
  const [formError, setFormError] = useState('');
  const [saved, setSaved] = useState(false);
  const grantable = new Set(grantableIds);
  const locked = new Set(lockedIds);
  const byPair = new Map(permissions.map((p) => [`${p.moduleId}:${p.actionId}`, p.id]));

  const { register, control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Values>({
    // Name and scope are disabled for system roles (so RHF reads them as undefined); validate only what is sent.
    resolver: (role?.isSystem ? zodResolver(systemRoleEditSchema) : zodResolver(roleSchema)) as Resolver<Values>,
    defaultValues: { name: role?.name ?? '', description: role?.description ?? '', scope: role?.scope ?? scopes[scopes.length - 1] ?? 'own_branch', permissionIds: role?.permissionIds ?? [] },
  });

  const onSubmit = async (values: Values) => {
    setFormError('');
    setSaved(false);
    let res: Response;
    let data: { fields?: Record<string, string[]>; message?: string } = {};
    try {
      // A system role's name and scope are fixed, so only send what can change.
      const body = role?.isSystem ? { description: values.description, permissionIds: values.permissionIds } : values;
      res = await fetch(role ? `/api/admin/roles/${role.id}` : '/api/admin/roles', { method: role ? 'PATCH' : 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      data = await res.json().catch(() => ({}));
    } catch {
      return setFormError('Could not reach the server. Check your connection and try again.');
    }
    if (res.ok) {
      if (role) { setSaved(true); router.refresh(); } else { router.push('/internal/admin/roles'); router.refresh(); }
      return;
    }
    if (data.fields) {
      let mapped = false;
      for (const f of FIELDS) {
        const msg = data.fields[f]?.[0];
        if (msg) { setError(f, { message: msg }); mapped = true; }
      }
      if (mapped) return;
    }
    setFormError(res.status === 409 || res.status === 403 ? (data.message ?? 'You are not allowed to do that.') : 'Something went wrong. Please try again.');
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="min-w-0 space-y-5" noValidate>
      <div>
        <p className="text-xs md:text-sm font-semibold uppercase tracking-[0.12em] text-[#ae754d]"><Link href="/internal/admin/roles" className="hover:underline">Roles</Link></p>
        <h1 className="mt-1 text-4xl md:text-5xl font-bold uppercase leading-none text-[#2a2322]" style={OSWALD}>{role ? role.name : 'New role'}</h1>
        {role?.isSystem && <p className="mt-2 text-sm text-[#5b4f4b]">System role: its name and scope are fixed, but its permissions can be edited.</p>}
      </div>

      <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
        <FormField label="Name" error={errors.name?.message}><input {...register('name')} disabled={role?.isSystem} autoComplete="off" className={inputCls} /></FormField>
        <FormField label="Scope" error={errors.scope?.message}>
          <select {...register('scope')} disabled={role?.isSystem} className={inputCls}>
            {(role && !scopes.includes(role.scope) ? [...scopes, role.scope] : scopes).map((s) => <option key={s} value={s}>{SCOPE_LABEL[s]}</option>)}
          </select>
        </FormField>
        <div className="sm:col-span-2"><FormField label="Description (optional)" error={errors.description?.message}><input {...register('description')} autoComplete="off" className={inputCls} /></FormField></div>
      </div>

      <div>
        <h2 className="mb-2 text-xl font-bold uppercase text-[#2a2322]" style={OSWALD}>Permissions</h2>
        <p className="mb-2 text-sm text-[#5b4f4b]">You can only grant permissions you hold yourself. Only a platform admin can change theme permissions.</p>
        <Controller
          control={control}
          name="permissionIds"
          render={({ field }) => (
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
                      <th scope="row" className="px-3 py-2 text-left font-medium text-[#2a2322]">{m.name}</th>
                      {actions.map((a) => {
                        const pid = byPair.get(`${m.id}:${a.id}`);
                        if (!pid) return <td key={a.id} className="px-3 py-2 text-center text-[#c9bcb2]">&ndash;</td>;
                        const checked = field.value.includes(pid);
                        const disabled = locked.has(pid) || (!checked && !grantable.has(pid));
                        return (
                          <td key={a.id} className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-[#c8151d]"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => field.onChange(checked ? field.value.filter((x) => x !== pid) : [...field.value, pid])}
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
          )}
        />
        {errors.permissionIds?.message && <p role="alert" className="mt-1 text-xs text-[#a3111a]">{errors.permissionIds.message}</p>}
      </div>

      <div className="max-w-xs">
        <FormError message={formError} />
        {saved && <p role="status" className="text-sm text-green-700">Saved.</p>}
        <SubmitButton pending={isSubmitting}>{role ? 'Save changes' : 'Create role'}</SubmitButton>
      </div>
    </form>
  );
}
