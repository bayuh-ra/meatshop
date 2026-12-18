'use client';

// One confirm dialog for the whole app, in the shop's own style (not the browser's grey box).
// Any client component calls `const confirm = useConfirm();` then `if (await confirm({ title, … })) …`.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { setLeaveAsker } from '@/lib/leave-guard';

export type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  /** The button that goes ahead. Default "Confirm". */
  confirmLabel?: string;
  /** The button that backs out. Default "Cancel". */
  cancelLabel?: string;
  /** Red action button, for a delete or a change that loses work. */
  destructive?: boolean;
};

type State = ConfirmOptions & { open: boolean };
const EMPTY: State = { open: false, title: '' };

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(EMPTY);
  // Resolves the promise the caller is awaiting; the button pressed decides true or false.
  const resolve = useRef<(result: boolean) => void>(() => {});

  const confirm = useCallback((options: ConfirmOptions) => {
    setState({ ...options, open: true });
    return new Promise<boolean>((res) => {
      resolve.current = res;
    });
  }, []);

  const settle = (result: boolean) => {
    resolve.current(result);
    setState((s) => ({ ...s, open: false }));
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <LeaveGuardBridge confirm={confirm} />
      <Dialog open={state.open} onOpenChange={(next) => !next && settle(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{state.title}</DialogTitle>
            {state.description && <DialogDescription>{state.description}</DialogDescription>}
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => settle(false)}>
              {state.cancelLabel ?? 'Cancel'}
            </Button>
            <Button type="button" variant={state.destructive ? 'destructive' : 'default'} onClick={() => settle(true)}>
              {state.confirmLabel ?? 'Confirm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider');
  return confirm;
}

// Lets the leave-the-page guard (lib/leave-guard.ts), which lives outside React, ask with this same dialog.
function LeaveGuardBridge({ confirm }: { confirm: (options: ConfirmOptions) => Promise<boolean> }) {
  useEffect(() => {
    setLeaveAsker((message) => confirm({ title: 'Leave without saving?', description: message, confirmLabel: 'Leave', cancelLabel: 'Stay', destructive: true }));
    return () => setLeaveAsker(null);
  }, [confirm]);
  return null;
}
