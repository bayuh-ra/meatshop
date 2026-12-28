'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { createInternalUserSchema, updateInternalUserSchema } from '@/schema/access';
import { VEHICLE_OPTIONS } from '@/components/delivery/helpers';
import { RIDER_ROLE } from '@/constants/routes';
import { FormError, FormField, PasswordField, SubmitButton, inputCls } from '@/components/forms/fields';
import { USERNAME_HINT, USERNAME_TAKEN, useUsernameTaken } from '@/components/auth/username-field';

export type RoleOption = { id: string; name: string; scope: 'platform' | 'all_branches' | 'own_branch' };
export type BranchOption = { id: string; name: string };
export type EditableUser = { id: string; email: string; name: string; userType: string; roleId: string | null; branchId: string | null };

type CreateValues = z.input<typeof createInternalUserSchema>;
type UpdateValues = z.input<typeof updateInternalUserSchema>;
type Props = {
  user?: EditableUser;
  roles: RoleOption[];
  branches: BranchOption[];
  /** A branch manager cannot add admins or pick another branch. */
  branchLocked: boolean;
  /** Own account: only the name may change. */
  self?: boolean;
  onDone: () => void;
};

const CREATE_FIELDS = ['email', 'username', 'name', 'password', 'userType', 'roleId', 'branchId'] as const;
const UPDATE_FIELDS = ['name', 'roleId', 'branchId'] as const;

async function send(url: string, method: string, body: unknown) {
  try {
    const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string[]>; message?: string };
    return { res, data };
  } catch {
    return null;
  }
}

export function UserForm({ user, roles, branches, branchLocked, self, onDone }: Props) {
  return user
    ? <EditForm user={user} roles={roles} branches={branches} branchLocked={branchLocked} self={self} onDone={onDone} />
    : <CreateForm roles={roles} branches={branches} branchLocked={branchLocked} onDone={onDone} />;
}

function CreateForm({ roles, branches, branchLocked, onDone }: Omit<Props, 'user' | 'self'>) {
  const router = useRouter();
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, setError, control, formState: { errors, isSubmitting } } = useForm<CreateValues>({
    resolver: zodResolver(createInternalUserSchema),
    defaultValues: {
      email: '', username: '', name: '', password: '', userType: 'branch_staff', roleId: '',
      branchId: branches.length === 1 || branchLocked ? branches[0]?.id : undefined,
    },
  });
  const userType = useWatch({ control, name: 'userType' });
  const roleScope = userType === 'admin' ? 'all_branches' : 'own_branch';
  const roleId = useWatch({ control, name: 'roleId' });
  const isRider = userType === 'branch_staff' && roles.find((r) => r.id === roleId)?.name === RIDER_ROLE;
  const taken = useUsernameTaken(useWatch({ control, name: 'username' }));

  const onSubmit = async (values: CreateValues) => {
    setFormError('');
    const out = await send('/api/admin/users', 'POST', values);
    if (!out) return setFormError('Could not reach the server. Check your connection and try again.');
    if (out.res.status === 201) { router.refresh(); onDone(); return; }
    if (out.res.status === 409 && out.data.error === 'USERNAME_TAKEN') return setError('username', { message: USERNAME_TAKEN });
    if (out.res.status === 409) return setError('email', { message: 'An account with this email already exists' });
    if (out.res.status === 400 && out.data.fields) {
      let mapped = false;
      for (const f of CREATE_FIELDS) {
        const msg = out.data.fields[f]?.[0];
        if (msg) { setError(f, { message: msg }); mapped = true; }
      }
      if (mapped) return;
    }
    setFormError(out.res.status === 403 ? (out.data.message ?? 'You are not allowed to do that.') : 'Something went wrong. Please try again.');
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <FormField label="Full name" error={errors.name?.message}><input {...register('name')} autoComplete="off" className={inputCls} /></FormField>
      <FormField label="Username" hint={USERNAME_HINT} error={errors.username?.message ?? taken}>
        <input {...register('username')} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="juan.delacruz" className={inputCls} />
      </FormField>
      <FormField label="Email" hint="The invite link goes here. Used only to verify the account and reset the password." error={errors.email?.message}><input {...register('email')} type="email" autoComplete="off" autoCapitalize="none" className={inputCls} /></FormField>
      <FormField label="Temporary password" hint="Share it with them directly. It is not emailed." error={errors.password?.message}>
        <PasswordField {...register('password')} autoComplete="new-password" />
      </FormField>
      <FormField label="User type" error={errors.userType?.message}>
        <select {...register('userType')} className={inputCls}>
          <option value="branch_staff">Branch staff</option>
          {!branchLocked && <option value="admin">Admin (all branches)</option>}
        </select>
      </FormField>
      <FormField label="Role" error={errors.roleId?.message}>
        <select {...register('roleId')} className={inputCls}>
          <option value="">Choose a role</option>
          {roles.filter((r) => r.scope === roleScope).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </FormField>
      {userType === 'branch_staff' && (
        <FormField label="Branch" error={errors.branchId?.message}>
          <select {...register('branchId')} disabled={branchLocked} className={inputCls}>
            <option value="">Choose a branch</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </FormField>
      )}
      {/* shouldUnregister drops these again when another role is picked. */}
      {isRider && (
        <>
          <FormField label="Vehicle" error={errors.rider?.vehicle?.message}>
            <select {...register('rider.vehicle', { shouldUnregister: true })} defaultValue="motorcycle" className={inputCls}>
              {VEHICLE_OPTIONS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </FormField>
          <FormField label="Plate no." error={errors.rider?.plateNo?.message}>
            <input {...register('rider.plateNo', { shouldUnregister: true })} autoComplete="off" className={inputCls} />
          </FormField>
          <FormField label="Phone (optional)" error={errors.rider?.phone?.message}>
            <input {...register('rider.phone', { shouldUnregister: true })} type="tel" autoComplete="off" className={inputCls} />
          </FormField>
        </>
      )}
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>Add user</SubmitButton>
    </form>
  );
}

function EditForm({ user, roles, branches, branchLocked, self, onDone }: Props & { user: EditableUser }) {
  const router = useRouter();
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<UpdateValues>({
    resolver: zodResolver(updateInternalUserSchema),
    defaultValues: { name: user.name, roleId: user.roleId ?? undefined, branchId: user.branchId ?? undefined },
  });
  const roleScope = user.userType === 'admin' ? 'all_branches' : 'own_branch';

  const onSubmit = async (values: UpdateValues) => {
    setFormError('');
    // Own account: the API only allows a name change.
    const body = self
      ? { name: values.name }
      : { name: values.name, ...(values.roleId !== user.roleId ? { roleId: values.roleId } : {}), ...(user.userType === 'branch_staff' ? { branchId: values.branchId } : {}) };
    const out = await send(`/api/admin/users/${user.id}`, 'PATCH', body);
    if (!out) return setFormError('Could not reach the server. Check your connection and try again.');
    if (out.res.ok) { router.refresh(); onDone(); return; }
    if (out.res.status === 400 && out.data.fields) {
      let mapped = false;
      for (const f of UPDATE_FIELDS) {
        const msg = out.data.fields[f]?.[0];
        if (msg) { setError(f, { message: msg }); mapped = true; }
      }
      if (mapped) return;
    }
    setFormError(out.res.status === 403 ? (out.data.message ?? 'You are not allowed to do that.') : 'Something went wrong. Please try again.');
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <p className="text-sm text-[#5b4f4b]">{user.email}</p>
      <FormField label="Full name" error={errors.name?.message}><input {...register('name')} className={inputCls} /></FormField>
      {!self && (
        <FormField label="Role" error={errors.roleId?.message}>
          <select {...register('roleId')} className={inputCls}>
            {roles.filter((r) => r.scope === roleScope).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </FormField>
      )}
      {!self && user.userType === 'branch_staff' && (
        <FormField label="Branch" error={errors.branchId?.message}>
          <select {...register('branchId')} disabled={branchLocked} className={inputCls}>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </FormField>
      )}
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>Save changes</SubmitButton>
    </form>
  );
}
