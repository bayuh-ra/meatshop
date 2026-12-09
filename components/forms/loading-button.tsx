'use client';

import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type LoadingButtonProps = { isLoading?: boolean; loadingText?: string } & React.ComponentProps<typeof Button>;

/**
 * A submit button that shows it is working. Disabled while loading, so a double click
 * cannot post the form twice (a second submit could be a second order or payment).
 */
export function LoadingButton({ isLoading, loadingText, children, disabled, ...props }: LoadingButtonProps) {
  return (
    <Button {...props} disabled={disabled || isLoading} aria-busy={isLoading || undefined}>
      {isLoading && <Loader2 className="animate-spin" aria-hidden />}
      {isLoading ? (loadingText ?? children) : children}
    </Button>
  );
}
