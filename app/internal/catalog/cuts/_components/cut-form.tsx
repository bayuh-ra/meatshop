'use client';

import { useState } from 'react';
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Minus, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { z } from 'zod';
import { cutSchema } from '@/schema/cut';
import type { CategoryRow } from '@/types/category';
import type { CutFeeType, CutRow } from '@/types/cut';
import { useCreateCut, useUpdateCut } from '@/hooks/use-cuts';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { applyApiError } from '@/lib/form-errors';
import { cn } from '@/lib/utils';

type Values = z.input<typeof cutSchema>;

const FIELDS = ['name', 'instructions', 'feeType', 'fee', 'prepMins', 'categoryIds', 'isActive'] as const;

const FEE_TYPES: { key: CutFeeType; label: string }[] = [
  { key: 'free', label: 'Free' },
  { key: 'per_kg', label: 'Per kg' },
  { key: 'per_piece', label: 'Per piece' },
];

/** What the editor panel shows: a new cut (optionally pre-ticked on a category) or an existing one. */
export type CutFormTarget = { mode: 'add'; categoryId: string | null } | { mode: 'edit'; cut: CutRow };

const toValues = (target: CutFormTarget): Values => {
  if (target.mode === 'add') {
    return { name: '', instructions: '', feeType: 'free', fee: '', prepMins: '0', categoryIds: target.categoryId ? [target.categoryId] : [], isActive: true };
  }
  const c = target.cut;
  return {
    name: c.name,
    instructions: c.instructions ?? '',
    feeType: c.feeType,
    fee: c.feeType === 'free' ? '' : String(c.feeCents / 100),
    prepMins: String(c.prepMins),
    categoryIds: c.categories.map((k) => k.id),
    isActive: c.isActive,
  };
};

const MAX_PREP = 240;

/** The demo editor's roomy field look, in theme colours. */
const FIELD =
  'w-full rounded-xl border border-border bg-card px-3 text-[15px] text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/50 focus:ring-4 focus:ring-primary/10 disabled:bg-muted aria-invalid:border-destructive';
const LABEL = 'text-sm font-semibold text-foreground';

function FieldError({ message }: { message?: string }) {
  return message ? (
    <p role="alert" className="mt-1.5 text-xs text-destructive">
      {message}
    </p>
  ) : null;
}

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

type Props = {
  target: CutFormTarget;
  /** Top-level categories in sort order, for "Offered on". */
  tops: CategoryRow[];
  perms: { create: boolean; update: boolean; delete: boolean };
  onSaved: (id: string) => void;
  onCancel: () => void;
  onDelete: (c: CutRow) => void;
};

/** Side panel that adds or edits one cut & prep option. */
export function CutForm({ target, tops, perms, onSaved, onCancel, onDelete }: Props) {
  const create = useCreateCut();
  const update = useUpdateCut();
  const [formError, setFormError] = useState('');
  const form = useForm<Values>({ resolver: zodResolver(cutSchema), defaultValues: toValues(target) });
  const isSaving = create.isPending || update.isPending;
  const editing = target.mode === 'edit' ? target.cut : null;
  const canEdit = editing ? perms.update : perms.create;
  const [name, feeType] = useWatch({ control: form.control, name: ['name', 'feeType'] });

  const onSubmit = form.handleSubmit(() => {
    setFormError('');
    const v = form.getValues();
    const onError = (err: unknown) => setFormError(applyApiError(err, form.setError, FIELDS));

    if (editing) {
      update.mutate(
        // "" clears the instructions.
        { id: editing.id, values: { ...v, instructions: v.instructions ?? '' } },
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
          toast.success(`Cut ${code} added`);
          onSaved(id);
        },
        onError,
      });
    }
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <p className="text-xs font-semibold tracking-[0.12em] text-brand-accent uppercase">{editing ? `Cut option · ${editing.code}` : 'New cut option'}</p>
        <h2 className="mt-1 font-display! text-3xl leading-tight break-words text-brand-ink">{name?.trim() || 'Untitled'}</h2>

        <fieldset disabled={!canEdit} className="mt-5 space-y-5">
          <Controller
            control={form.control}
            name="name"
            render={({ field, fieldState }) => (
              <div>
                <label htmlFor="name" className={LABEL}>
                  Name shoppers see <span className="text-primary" aria-hidden>*</span>
                </label>
                <input
                  {...field}
                  id="name"
                  autoComplete="off"
                  maxLength={60}
                  aria-invalid={Boolean(fieldState.error)}
                  className={cn(FIELD, 'mt-1.5 h-12')}
                />
                <FieldError message={fieldState.error?.message} />
              </div>
            )}
          />

          <Controller
            control={form.control}
            name="instructions"
            render={({ field, fieldState }) => (
              <div>
                <label htmlFor="instructions" className={LABEL}>
                  Instructions for pickers
                </label>
                <textarea
                  {...field}
                  value={field.value ?? ''}
                  id="instructions"
                  rows={3}
                  maxLength={300}
                  placeholder="Shown next to the cut on the pick list"
                  aria-invalid={Boolean(fieldState.error)}
                  className={cn(FIELD, 'mt-1.5 py-2.5')}
                />
                <FieldError message={fieldState.error?.message} />
              </div>
            )}
          />

          <div>
            <p className={LABEL}>Price add-on</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Controller
                control={form.control}
                name="feeType"
                render={({ field }) => (
                  <div className="inline-flex rounded-xl bg-muted p-1" role="group" aria-label="Price add-on type">
                    {FEE_TYPES.map((o) => (
                      <button
                        key={o.key}
                        type="button"
                        aria-pressed={field.value === o.key}
                        onClick={() => {
                          field.onChange(o.key);
                          if (o.key === 'free') form.setValue('fee', '', { shouldDirty: true });
                          form.clearErrors('fee');
                        }}
                        className={cn(
                          'h-10 rounded-lg px-3 text-[15px] whitespace-nowrap',
                          field.value === o.key ? 'bg-background font-semibold text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
              />
              <Controller
                control={form.control}
                name="fee"
                render={({ field, fieldState }) => (
                  <label
                    className={cn(
                      'flex h-12 w-32 shrink-0 items-center rounded-xl border border-border bg-card px-3 focus-within:border-primary/50 focus-within:ring-4 focus-within:ring-primary/10',
                      feeType === 'free' && 'bg-muted',
                      fieldState.error && 'border-destructive',
                    )}
                  >
                    <span className="text-[15px] font-semibold text-muted-foreground">₱</span>
                    <input
                      id="fee"
                      inputMode="decimal"
                      aria-label="Add-on amount"
                      aria-invalid={Boolean(fieldState.error)}
                      disabled={feeType === 'free'}
                      placeholder="0"
                      value={feeType === 'free' ? '' : String(field.value ?? '')}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      className="min-w-0 flex-1 bg-transparent px-1.5 text-[17px] font-semibold text-foreground outline-none placeholder:text-muted-foreground"
                    />
                    {feeType !== 'free' && <span className="text-sm text-muted-foreground">{feeType === 'per_piece' ? '/pc' : '/kg'}</span>}
                  </label>
                )}
              />
            </div>
            <FieldError message={form.formState.errors.fee?.message} />
          </div>

          <Controller
            control={form.control}
            name="prepMins"
            render={({ field, fieldState }) => {
              const mins = Number(field.value) || 0;
              const set = (n: number) => field.onChange(String(Math.min(MAX_PREP, Math.max(0, n))));
              return (
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className={LABEL}>Extra prep time</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">Added to the order&apos;s prep target</p>
                    </div>
                    <div className="flex h-12 shrink-0 items-center rounded-xl border border-border bg-card">
                      <button
                        type="button"
                        aria-label="1 minute less"
                        disabled={mins <= 0}
                        onClick={() => set((Number(form.getValues('prepMins')) || 0) - 1)}
                        className="flex h-full w-10 items-center justify-center text-foreground disabled:text-muted-foreground/50"
                      >
                        <Minus className="size-4" />
                      </button>
                      <span className="min-w-[84px] text-center font-display! text-2xl text-foreground tabular-nums" aria-live="polite">
                        +{mins} min
                      </span>
                      <button
                        type="button"
                        aria-label="1 minute more"
                        disabled={mins >= MAX_PREP}
                        onClick={() => set((Number(form.getValues('prepMins')) || 0) + 1)}
                        className="flex h-full w-10 items-center justify-center text-foreground disabled:text-muted-foreground/50"
                      >
                        <Plus className="size-4" />
                      </button>
                    </div>
                  </div>
                  <FieldError message={fieldState.error?.message} />
                </div>
              );
            }}
          />

          <Controller
            control={form.control}
            name="categoryIds"
            render={({ field, fieldState }) => {
              const ids = field.value ?? [];
              const toggle = (id: string) => field.onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
              return (
                <div>
                  <p className={LABEL}>
                    Offer on <span className="text-primary" aria-hidden>*</span>
                  </p>
                  {tops.length === 0 ? (
                    <p className="mt-1.5 text-xs text-muted-foreground">Add a category first.</p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Offer on">
                      {tops.map((t) => {
                        const on = ids.includes(t.id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => toggle(t.id)}
                            className={cn(
                              'inline-flex h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors disabled:opacity-60',
                              on ? 'border-brand-ink bg-brand-ink text-background' : 'border-border bg-card text-foreground hover:bg-muted',
                            )}
                          >
                            {on ? <Check className="size-4" strokeWidth={2.5} /> : <Plus className="size-4" />}
                            {t.name}
                            {!t.showInApp && <span className={cn('text-[11px] font-medium', on ? 'opacity-70' : 'text-muted-foreground')}>Hidden</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <FieldError message={fieldState.error?.message} />
                </div>
              );
            }}
          />

          <Controller
            control={form.control}
            name="isActive"
            render={({ field }) => (
              <div className="flex items-center gap-3 rounded-xl bg-muted px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className={LABEL}>Offered to shoppers</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">Turn off to stop new orders using it; past orders keep it</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(field.value)}
                  aria-label="Offered to shoppers"
                  onClick={() => field.onChange(!field.value)}
                  className="-m-1.5 inline-flex min-h-11 min-w-11 items-center justify-center disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className={cn('relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors', field.value ? 'bg-[var(--color-emerald)]' : 'bg-muted-foreground/30')}>
                    <span className={cn('absolute top-1 size-5 rounded-full bg-background shadow transition-transform', field.value ? 'translate-x-6' : 'translate-x-1')} />
                  </span>
                </button>
              </div>
            )}
          />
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
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
            {editing && perms.delete && (
              <Button type="button" variant="outline" className="text-destructive" onClick={() => onDelete(editing)}>
                <Trash2 /> Delete
              </Button>
            )}
            {canEdit && (
              <div className="ml-auto flex gap-2">
                <Button type="button" variant="outline" onClick={onCancel}>
                  Cancel
                </Button>
                <LoadingButton type="submit" isLoading={isSaving} loadingText="Saving…" disabled={editing ? !form.formState.isDirty : false}>
                  {editing ? 'Save changes' : 'Add cut option'}
                </LoadingButton>
              </div>
            )}
          </div>
        )}
      </form>
    </FormProvider>
  );
}
