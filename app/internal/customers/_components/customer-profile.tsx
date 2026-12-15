'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import type { CustomerRow } from '@/types/customer';
import { useSetCustomerStatus } from '@/hooks/use-customers';
import { errorMessage } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { StatusPill, fullName, joined, peso } from './columns';

type Props = { customer: CustomerRow | null; canUpdate: boolean; onClose: () => void };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-[#1d1716] break-words">{children}</dd>
    </div>
  );
}

/** The customer's details in a side panel, with Suspend / Reactivate when the user may change accounts. */
export function CustomerProfile({ customer, canUpdate, onClose }: Props) {
  const [confirming, setConfirming] = useState(false);
  const update = useSetCustomerStatus();

  const suspended = customer?.status === 'suspended';
  const canToggle = !!customer && canUpdate && customer.status !== 'deactivated' && !customer.suspendedByPlatform;

  function toggle() {
    if (!customer) return;
    const status = suspended ? 'active' : 'suspended';
    update.mutate(
      { id: customer.id, values: { status } },
      {
        onSuccess: () => {
          toast.success(suspended ? 'Customer reactivated' : 'Customer suspended');
          setConfirming(false);
        },
        onError: (err) => {
          toast.error(errorMessage(err));
          setConfirming(false);
        },
      },
    );
  }

  return (
    <>
      <Sheet open={!!customer} onOpenChange={(o) => !o && onClose()}>
        <SheetContent className="w-full max-w-full overflow-y-auto sm:max-w-[480px]">
          {customer && (
            <>
              <SheetHeader>
                <SheetTitle>{fullName(customer)}</SheetTitle>
                <SheetDescription>Customer since {joined(customer.createdAt)}</SheetDescription>
                <div className="pt-1"><StatusPill status={customer.status} /></div>
              </SheetHeader>

              <div className="space-y-5 px-4 pb-6">
                {customer.suspendedByPlatform && (
                  <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">Suspended by LAP IT. Only LAP IT can change this account&apos;s status.</p>
                )}
                <dl className="grid grid-cols-2 gap-4">
                  <Field label="Username">{customer.username ?? '—'}</Field>
                  <Field label="Mobile">{customer.mobile}</Field>
                  <Field label="Email">{customer.email}</Field>
                  <Field label="Email verified">{customer.emailVerified ? 'Yes' : 'No'}</Field>
                  <Field label="Wallet balance">{peso(customer.walletBalanceCents)}</Field>
                  <Field label="Orders">{customer.ordersCount}</Field>
                </dl>

                <section>
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500">Saved addresses</h3>
                  {customer.addresses.length === 0 ? (
                    <p className="mt-1 text-sm text-gray-500">No saved addresses.</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {customer.addresses.map((a) => (
                        <li key={a.id} className="rounded-md border border-[#eadfd6] p-3 text-sm">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{a.label ?? 'Address'}</span>
                            {a.isDefault && <span className="rounded-full bg-[#fdf1f0] px-2 py-0.5 text-xs font-medium text-primary">Default</span>}
                          </div>
                          <p className="mt-1 text-gray-600">{a.line}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section>
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-500">Orders</h3>
                  <p className="mt-1 text-sm text-gray-500">{customer.ordersCount === 0 ? 'No orders yet.' : `${customer.ordersCount} orders.`}</p>
                </section>

                {canToggle && (
                  <Button variant={suspended ? 'default' : 'destructive'} onClick={() => setConfirming(true)}>
                    {suspended ? 'Reactivate' : 'Suspend'}
                  </Button>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{suspended ? 'Reactivate this customer?' : 'Suspend this customer?'}</DialogTitle>
            <DialogDescription>
              {suspended
                ? 'They will be able to log in again.'
                : 'They are logged out now and cannot log in until you reactivate them.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
            <Button variant={suspended ? 'default' : 'destructive'} disabled={update.isPending} onClick={toggle}>
              {suspended ? 'Reactivate' : 'Suspend'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
