'use client';

// Delete a product that was never used. The server refuses one with orders, deliveries or other history and says why.

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ProductRow } from '@/types/product';
import { useDeleteProduct } from '@/hooks/use-products';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CARD, apiMessage } from '@/app/internal/catalog/_components/form-styles';
import { lastListHref } from './product-links';

export function ProductDelete({ product: p }: { product: ProductRow }) {
  const router = useRouter();
  const remove = useDeleteProduct();
  const [open, setOpen] = useState(false);

  const onOpenChange = (next: boolean) => {
    if (remove.isPending) return;
    remove.reset();
    setOpen(next);
  };
  const onDelete = () =>
    remove.mutate(p.id, {
      onSuccess: () => {
        toast.success(`${p.name} deleted. ${p.sku} can be used again.`);
        router.replace(lastListHref());
      },
    });

  return (
    <section className={`${CARD} mt-4 flex flex-wrap items-center justify-between gap-3`} aria-labelledby="p-delete-title">
      <div className="min-w-0">
        <h2 id="p-delete-title" className="text-base font-semibold text-foreground">Delete product</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">Only for products with no orders, deliveries or stock history. {p.sku} can then be used again.</p>
      </div>
      <Button type="button" variant="outline" className="text-destructive" onClick={() => onOpenChange(true)}>
        <Trash2 aria-hidden /> Delete product
      </Button>

      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {p.name}?</DialogTitle>
            <DialogDescription>This can&apos;t be undone. Its photos and prices are deleted too. Delete {p.sku} in iBS as well, so receipts stay correct.</DialogDescription>
          </DialogHeader>
          {remove.isError && <p role="alert" className="text-sm text-destructive">{apiMessage(remove.error)}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={remove.isPending}>
              {remove.isError ? 'Close' : 'Cancel'}
            </Button>
            {!remove.isError && (
              <Button variant="destructive" onClick={onDelete} disabled={remove.isPending || remove.isSuccess}>
                {remove.isPending || remove.isSuccess ? 'Deleting…' : 'Delete'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
