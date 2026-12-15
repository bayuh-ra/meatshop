'use client';

import { useState } from 'react';
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { z } from 'zod';
import { categorySchema } from '@/schema/category';
import type { CategoryRow } from '@/types/category';
import { useCreateCategory, useUpdateCategory } from '@/hooks/use-categories';
import { CategoryIcon } from '@/components/category-icon';
import { InputField } from '@/components/forms/input-field';
import { TextareaField } from '@/components/forms/textarea-field';
import { CheckboxField } from '@/components/forms/checkbox-field';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { applyApiError } from '@/lib/form-errors';
import { toUpdateValues } from './category-payload';

type Values = z.input<typeof categorySchema>;

const FIELDS = ['name', 'parentId', 'description', 'showInApp', 'coldChainRequired'] as const;

/** What the editor panel shows: a new category (optionally under a parent) or an existing one. */
export type CategoryFormTarget = { mode: 'add'; parentId: string | null } | { mode: 'edit'; category: CategoryRow };

const toValues = (target: CategoryFormTarget): Values => {
  const c = target.mode === 'edit' ? target.category : null;
  const parentId = target.mode === 'add' ? target.parentId : (c?.parentId ?? null);
  return {
    name: c?.name ?? '',
    parentId: parentId ?? '',
    description: c?.description ?? '',
    showInApp: c?.showInApp ?? true,
    coldChainRequired: c?.coldChainRequired ?? false,
  };
};

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

type Props = {
  target: CategoryFormTarget;
  /** All categories, for the Parent list. */
  categories: CategoryRow[];
  perms: { create: boolean; update: boolean; delete: boolean };
  onSaved: (id: string) => void;
  onCancel: () => void;
  onDelete: (c: CategoryRow) => void;
};

/** Side panel that adds or edits one category or subcategory. */
export function CategoryForm({ target, categories, perms, onSaved, onCancel, onDelete }: Props) {
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const [formError, setFormError] = useState('');
  const form = useForm<Values>({ resolver: zodResolver(categorySchema), defaultValues: toValues(target) });
  const isSaving = create.isPending || update.isPending;
  const editing = target.mode === 'edit' ? target.category : null;
  const canEdit = editing ? perms.update : perms.create;

  const [parentId, name] = useWatch({ control: form.control, name: ['parentId', 'name'] });
  const parent = parentId ? categories.find((c) => c.id === parentId) : undefined;
  // A parent must be top-level and not itself; a category with subcategories stays top-level.
  const parents = categories.filter((c) => !c.parentId && c.id !== editing?.id).sort((a, b) => a.sortOrder - b.sortOrder);
  const parentLocked = (editing?.childCount ?? 0) > 0;

  const onSubmit = form.handleSubmit(() => {
    setFormError('');
    const v = form.getValues();
    const onError = (err: unknown) => setFormError(applyApiError(err, form.setError, FIELDS));

    if (editing) {
      update.mutate(
        { id: editing.id, values: toUpdateValues(v) },
        {
          onSuccess: () => {
            toast.success(`${v.name.trim()} saved`);
            onSaved(editing.id);
          },
          onError,
        },
      );
    } else {
      create.mutate(v, {
        onSuccess: ({ id, code }) => {
          toast.success(`Category ${code} added`);
          onSaved(id);
        },
        onError,
      });
    }
  });

  const eyebrow = parent ? `${parent.name} › Subcategory` : editing ? 'Category' : 'New category';

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <p className="text-xs font-semibold tracking-[0.12em] text-brand-accent uppercase">{eyebrow}</p>
        <h2 className="mt-1 font-display! text-3xl leading-tight break-words text-brand-ink">{name?.trim() || 'Untitled'}</h2>
        {editing && (
          <p className="mt-1 text-sm text-muted-foreground">
            Code <span className="font-mono text-foreground">{editing.code}</span> · Sort {editing.sortOrder}
          </p>
        )}

        <fieldset disabled={!canEdit} className="mt-4 space-y-4">
          <InputField<Values> name="name" label="Name" isRequired autoComplete="off" maxLength={60} />

          <Controller
            control={form.control}
            name="parentId"
            render={({ field, fieldState }) => (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="parentId">Parent</Label>
                <select
                  id="parentId"
                  value={field.value ?? ''}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  disabled={parentLocked}
                  aria-invalid={Boolean(fieldState.error)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
                >
                  <option value="">None (top-level)</option>
                  {parents.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {parentLocked && <p className="text-xs text-muted-foreground">Has subcategories, so it stays top-level.</p>}
                {fieldState.error && (
                  <p role="alert" className="text-xs text-destructive">
                    {fieldState.error.message}
                  </p>
                )}
              </div>
            )}
          />

          <TextareaField<Values> name="description" label="Short description" rows={3} maxLength={500} />

          {/* Shoppers see icons for top-level categories only. */}
          {!parent && (
            <div className="flex items-center gap-3 rounded-lg border border-border px-4 py-3">
              <span className="flex size-14 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-background text-primary">
                <CategoryIcon name={name ?? ''} className="size-7" />
              </span>
              <div>
                <p className="text-sm font-medium text-foreground">Icon</p>
                <p className="text-xs text-muted-foreground">Picked from the name. Names we don&apos;t know get a basket.</p>
              </div>
            </div>
          )}

          <div className="rounded-lg bg-muted px-4 py-3">
            <CheckboxField<Values> name="showInApp" label="Show in customer app" description="Hidden categories and their products disappear for shoppers" />
          </div>
          <div className="rounded-lg bg-muted px-4 py-3">
            <CheckboxField<Values>
              name="coldChainRequired"
              label="Cold chain required"
              description="Adds the insulated-bag check at packing and the 60-min delivery limit"
            />
          </div>
        </fieldset>

        {editing && (
          <div className="mt-4 space-y-0.5 text-xs text-muted-foreground">
            <p>
              Created {formatWhen(editing.createdAt)} by {editing.createdByName ?? '—'}
            </p>
            <p>
              Modified {formatWhen(editing.updatedAt)} by {editing.updatedByName ?? '—'}
            </p>
          </div>
        )}

        {formError && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {formError}
          </p>
        )}

        {(canEdit || (editing && perms.delete)) && (
          <div className="mt-5 border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-2">
              {editing && perms.delete && (
                <Button type="button" variant="outline" className="text-destructive" disabled={parentLocked} onClick={() => onDelete(editing)}>
                  <Trash2 /> Delete
                </Button>
              )}
              {canEdit && (
                <div className="ml-auto flex gap-2">
                  <Button type="button" variant="outline" onClick={onCancel}>
                    Cancel
                  </Button>
                  <LoadingButton type="submit" isLoading={isSaving} loadingText="Saving…" disabled={editing ? !form.formState.isDirty : false}>
                    {editing ? 'Save changes' : parent ? 'Add subcategory' : 'Add category'}
                  </LoadingButton>
                </div>
              )}
            </div>
            {editing && perms.delete && parentLocked && (
              <p className="mt-2 text-xs text-muted-foreground">
                Move or delete its {editing.childCount} {editing.childCount === 1 ? 'subcategory' : 'subcategories'} first.
              </p>
            )}
          </div>
        )}
      </form>
    </FormProvider>
  );
}
