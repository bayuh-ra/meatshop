'use client';

// Reference screen for the foundation pieces: TanStack Query hooks (hooks/access/use-actions),
// the shared DataTable (components/data-table) and form fields (components/forms).

import { useMemo, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Trash2 } from 'lucide-react';
import { actionSchema } from '@/schema/access';
import type { ActionRow } from '@/types/access';
import { useActions, useCreateAction, useDeleteAction } from '@/hooks/access/use-actions';
import { useDataTableClient } from '@/hooks/use-data-table-client';
import { DataTable } from '@/components/data-table/data-table';
import { DataTableColumnHeader } from '@/components/data-table/data-table-column-header';
import { DataTableSearch } from '@/components/data-table/data-table-search';
import { InputField } from '@/components/forms/input-field';
import { LoadingButton } from '@/components/forms/loading-button';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api-client';
import { applyApiError } from '@/lib/form-errors';

type Values = z.input<typeof actionSchema>;

const OSWALD = { fontFamily: 'var(--font-oswald), Oswald, sans-serif' };
const FIELDS = ['key', 'name', 'description'] as const;

export function ActionsManager({ actions: initial, perms }: { actions: ActionRow[]; perms: { create: boolean; delete: boolean } }) {
  const { data: actions = [] } = useActions(initial);
  const del = useDeleteAction();
  const [error, setError] = useState('');

  const columns = useMemo<ColumnDef<ActionRow>[]>(() => [
    {
      accessorKey: 'key',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Key" />,
      cell: ({ row }) => (
        <span className="font-mono text-brand-ink">
          {row.original.key}
          {row.original.isSystem && <span className="ml-2 rounded-full bg-[#f5f1ec] px-2 py-0.5 font-sans text-xs text-[#5b4f4b]">system</span>}
        </span>
      ),
    },
    { accessorKey: 'name', header: ({ column }) => <DataTableColumnHeader column={column} title="Name" /> },
    {
      id: 'permissions',
      accessorFn: (a) => a._count.permissions,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Permissions" />,
    },
    {
      id: 'delete',
      enableSorting: false,
      header: '',
      cell: ({ row }) => {
        const a = row.original;
        if (!perms.delete || a.isSystem) return null;
        const inUse = a._count.permissions > 0;
        return (
          <div className="text-right">
            <Button
              variant="outline"
              size="icon"
              className="text-primary-hover"
              disabled={inUse || (del.isPending && del.variables === a.id)}
              title={inUse ? 'Used by permissions' : undefined}
              aria-label={`Delete ${a.name}`}
              onClick={() => {
                setError('');
                del.mutate(a.id, { onError: (err) => setError(errorMessage(err)) });
              }}
            >
              <Trash2 />
            </Button>
          </div>
        );
      },
    },
  ], [perms.delete, del]);

  const { table, globalFilter, setGlobalFilter } = useDataTableClient({ data: actions, columns });

  return (
    <div className="min-w-0">
      <p className="text-xs md:text-sm font-semibold uppercase tracking-[0.12em] text-primary">{actions.length} actions</p>
      <h1 className="mt-1 mb-2 text-4xl md:text-5xl font-bold uppercase leading-none text-brand-ink" style={OSWALD}>Actions</h1>
      <p className="mb-5 max-w-2xl text-sm text-[#5b4f4b]">A new action only does something where the code checks for it. System actions cannot be deleted.</p>

      {error && <p role="alert" className="mb-3 text-sm text-primary-hover">{error}</p>}

      <div className="grid gap-5 lg:grid-cols-[1fr_320px] items-start">
        <DataTable table={table} emptyText="No actions yet." toolbar={<DataTableSearch value={globalFilter} onChange={setGlobalFilter} placeholder="Search actions" />} />
        {perms.create && <AddActionForm />}
      </div>
    </div>
  );
}

function AddActionForm() {
  const create = useCreateAction();
  const [formError, setFormError] = useState('');
  const form = useForm<Values>({ resolver: zodResolver(actionSchema), defaultValues: { key: '', name: '', description: '' } });

  const onSubmit = form.handleSubmit((values) => {
    setFormError('');
    create.mutate(values, {
      onSuccess: () => form.reset(),
      onError: (err) => setFormError(applyApiError(err, form.setError, FIELDS)),
    });
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-3 rounded-lg border border-[#e8ddd4] bg-[#f5f1ec] p-4" noValidate>
        <h2 className="text-xl font-bold uppercase text-brand-ink" style={OSWALD}>Add action</h2>
        <InputField<Values> name="key" label="Key" description="Lowercase letters, digits and underscores" isRequired autoComplete="off" autoCapitalize="none" />
        <InputField<Values> name="name" label="Name" isRequired autoComplete="off" />
        <InputField<Values> name="description" label="Description (optional)" autoComplete="off" />
        {formError && <p role="alert" className="text-sm text-primary-hover">{formError}</p>}
        <LoadingButton type="submit" isLoading={create.isPending} loadingText="Adding…" className="w-full">Add action</LoadingButton>
      </form>
    </FormProvider>
  );
}
