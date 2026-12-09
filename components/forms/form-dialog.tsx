'use client';

import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

type Props = {
  isOpen: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  className?: string;
  /** The form. Mounted only while open, so each open starts fresh. */
  children: ReactNode;
};

/** Dialog shell for an add/edit form. */
export function FormDialog({ isOpen, title, description = 'Fields marked * are required.', onClose, className, children }: Props) {
  return (
    <Dialog open={isOpen} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-lg', className)}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {isOpen && children}
      </DialogContent>
    </Dialog>
  );
}
