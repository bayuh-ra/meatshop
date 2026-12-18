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
  /** For long forms: a click beside the pop-up doesn't close it. */
  keepOpenOnOutsideClick?: boolean;
  /** The form. Mounted only while open, so each open starts fresh. */
  children: ReactNode;
};

/** Dialog shell for an add/edit form. */
export function FormDialog({ isOpen, title, description = 'Fields marked * are required.', onClose, className, keepOpenOnOutsideClick, children }: Props) {
  return (
    <Dialog open={isOpen} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-lg', className)} onInteractOutside={(e) => keepOpenOnOutsideClick && e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {isOpen && children}
      </DialogContent>
    </Dialog>
  );
}
