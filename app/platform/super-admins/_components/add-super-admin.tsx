'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { toast } from 'sonner';
import { Plus, X } from 'lucide-react';
import { createSuperAdminSchema } from '@/schema/platform';
import { FormError, FormField, PasswordField, SubmitButton, inputCls } from '@/components/forms/fields';
import { USERNAME_HINT, USERNAME_TAKEN, useUsernameTaken } from '@/components/auth/username-field';
import { ApiError, apiFetch, errorMessage } from '@/lib/api-client';

type Values = z.input<typeof createSuperAdminSchema>;
const FIELDS = ['email', 'username', 'name', 'password'] as const;

/** "Add super admin" button that opens the form in a side panel. */
export function AddSuperAdmin() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="h-10 px-4 rounded-lg bg-primary text-white text-sm font-semibold flex items-center gap-2 hover:bg-primary-hover self-start">
        <Plus className="w-4 h-4" /> Add super admin
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setOpen(false)}>
          <div className="w-full max-w-md h-full bg-white p-5 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold" style={{ fontFamily: 'var(--font-oswald)' }}>Add super admin</h2>
              <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="p-1 rounded hover:bg-gray-100"><X className="w-5 h-5" /></button>
            </div>
            <AddForm onDone={() => setOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}

function AddForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [formError, setFormError] = useState('');
  const { register, handleSubmit, setError, control, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(createSuperAdminSchema),
    defaultValues: { email: '', username: '', name: '', password: '' },
  });
  const taken = useUsernameTaken(useWatch({ control, name: 'username' }));

  const onSubmit = async (values: Values) => {
    setFormError('');
    try {
      await apiFetch('/api/admin/platform/super-admins', { method: 'POST', body: values });
      toast.success(`${values.name} added`, { description: 'They must verify their email before they can log in.' });
      router.refresh();
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'USERNAME_TAKEN') return setError('username', { message: USERNAME_TAKEN });
      if (err instanceof ApiError && err.code === 'EMAIL_TAKEN') return setError('email', { message: 'An account with this email already exists' });
      if (err instanceof ApiError && err.fields) {
        let mapped = false;
        for (const f of FIELDS) {
          const msg = err.fields[f]?.[0];
          if (msg) { setError(f, { message: msg }); mapped = true; }
        }
        if (mapped) return;
      }
      setFormError(errorMessage(err));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
      <FormField label="Full name" error={errors.name?.message}><input {...register('name')} autoComplete="off" className={inputCls} /></FormField>
      <FormField label="Username" hint={USERNAME_HINT} error={errors.username?.message ?? taken}>
        <input {...register('username')} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="juan.delacruz" className={inputCls} />
      </FormField>
      <FormField label="Email" hint="The verify link goes here. Used only to verify the account and reset the password." error={errors.email?.message}>
        <input {...register('email')} type="email" autoComplete="off" autoCapitalize="none" className={inputCls} />
      </FormField>
      <FormField label="Temporary password" hint="Share it with them directly. It is not emailed." error={errors.password?.message}>
        <PasswordField {...register('password')} autoComplete="new-password" />
      </FormField>
      <FormError message={formError} />
      <SubmitButton pending={isSubmitting}>Add super admin</SubmitButton>
    </form>
  );
}
