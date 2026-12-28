'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';

const COPY = {
  failed: { title: 'Mark delivery failed', help: 'Say why, so it can be re-dispatched.', placeholder: 'e.g. No one home', confirm: 'Mark failed' },
  cancel: { title: 'Cancel order', help: 'This cannot be undone. The items go back into stock, even if the order is already on the road.', placeholder: 'e.g. Customer changed their mind', confirm: 'Cancel order' },
};

/** Moves that need a reason, which is kept on the order's history. */
export function ReasonDialog({ to, number, pending, onClose, onSubmit }: {
  to: keyof typeof COPY;
  number: string;
  pending: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const { title, help, placeholder, confirm } = COPY[to];
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md w-[calc(100%-1.5rem)] p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{title} · {number}</DialogTitle>
          <DialogDescription>{help}</DialogDescription>
        </DialogHeader>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus aria-label="Reason" placeholder={placeholder} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Back</Button>
          <Button disabled={pending || !reason.trim()} onClick={() => onSubmit(reason.trim())}>{confirm}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
