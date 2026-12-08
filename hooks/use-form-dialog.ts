'use client';

import { useCallback, useState } from 'react';

/**
 * Open/close state for an add-or-edit dialog.
 * `open()` = add, `open(record)` = edit that record; `record` is null when adding.
 */
export function useFormDialog<T>() {
  const [isOpen, setIsOpen] = useState(false);
  const [record, setRecord] = useState<T | null>(null);

  const open = useCallback((next: T | null = null) => {
    setRecord(next);
    setIsOpen(true);
  }, []);
  const close = useCallback(() => setIsOpen(false), []);

  return { isOpen, record, open, close };
}
