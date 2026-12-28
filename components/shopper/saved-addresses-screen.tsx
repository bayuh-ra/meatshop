'use client';

// My account → Saved addresses: the customer's own address book.

import { BriefcaseBusiness, House, MapPin, Plus } from 'lucide-react';
import { useConfirm } from '@/components/providers/confirm-provider';
import { FormDialog } from '@/components/forms/form-dialog';
import { Button } from '@/components/ui/button';
import { useAddresses, useDeleteAddress, useUpdateAddress } from '@/hooks/use-addresses';
import { useFormDialog } from '@/hooks/use-form-dialog';
import { errorMessage } from '@/lib/api-client';
import type { SavedCustomerAddress } from '@/types/customer-address';
import { AccountCard, AccountLayout } from './account-pages';
import { CustomerAddressForm } from './address-form';

const addressIcon = (label: string | null) => (label === 'Home' ? House : label === 'Office' || label === 'Work' ? BriefcaseBusiness : MapPin);

export function SavedAddressesScreen() {
  const list = useAddresses();
  const makeDefault = useUpdateAddress();
  const remove = useDeleteAddress();
  const confirm = useConfirm();
  const dialog = useFormDialog<SavedCustomerAddress>();
  const error = list.error ?? makeDefault.error ?? remove.error;

  const onDelete = async (a: SavedCustomerAddress) => {
    if (!(await confirm({ title: 'Delete this address?', description: `${a.line}. Orders you already placed keep it.`, confirmLabel: 'Delete', destructive: true }))) return;
    remove.mutate(a.id);
  };

  return (
    <AccountLayout active="addresses">
      <AccountCard
        title="Saved addresses"
        sub="Where we deliver your orders."
        bodyClass="space-y-5"
        action={
          <Button onClick={() => dialog.open()}>
            <Plus aria-hidden /> Add address
          </Button>
        }
      >
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage(error)}
          </p>
        )}
        {list.isPending && <p className="text-[15px] text-muted-foreground">Loading…</p>}
        {list.data?.length === 0 && <p className="text-[15px] text-muted-foreground">No saved addresses yet.</p>}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {list.data?.map((a) => {
            const Icon = addressIcon(a.label);
            return (
              <article key={a.id} className="rounded-lg border border-border p-4 md:p-5 min-w-0 flex flex-col">
                <div className="flex items-center gap-2.5">
                  <Icon className="w-5 h-5 text-brand-ink shrink-0" strokeWidth={1.75} aria-hidden />
                  <h3 className="text-[17px] font-semibold text-brand-ink">{a.label ?? 'Address'}</h3>
                  {a.isDefault && <span className="ml-auto rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-brand-ink">Default</span>}
                </div>
                <p className="text-[15px] text-brand-ink mt-2.5 break-words">{a.line}</p>
                {a.landmark && <p className="text-[13px] text-muted-foreground mt-2 break-words">{a.landmark}</p>}
                <div className="flex flex-wrap gap-2 mt-auto pt-4">
                  <Button variant="outline" size="sm" onClick={() => dialog.open(a)}>Edit</Button>
                  {!a.isDefault && (
                    <Button variant="outline" size="sm" disabled={makeDefault.isPending} onClick={() => makeDefault.mutate({ id: a.id, values: { isDefault: true } })}>
                      Set as default
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" disabled={remove.isPending} onClick={() => onDelete(a)}>Delete</Button>
                </div>
              </article>
            );
          })}
        </div>
      </AccountCard>

      <FormDialog isOpen={dialog.isOpen} title={dialog.record ? 'Edit address' : 'Add address'} onClose={dialog.close} keepOpenOnOutsideClick>
        <CustomerAddressForm key={dialog.record?.id ?? 'new'} saved={dialog.record} onSaved={dialog.close} />
      </FormDialog>
    </AccountLayout>
  );
}
