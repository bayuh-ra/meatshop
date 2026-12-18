'use client';

import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export type FieldShellProps = {
  name: string;
  label?: string;
  description?: string;
  error?: string;
  isRequired?: boolean;
  className?: string;
  children: React.ReactNode;
};

/**
 * The label / control / description / error stack every field shares.
 * The description and the error are wired to aria-describedby through predictable ids,
 * so screen readers announce them.
 */
export function FieldShell({ name, label, description, error, isRequired, className, children }: FieldShellProps) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      {label && (
        <Label htmlFor={name}>
          {label}
          {isRequired && <span className="text-primary" aria-hidden>*</span>}
        </Label>
      )}
      {children}
      {description && !error && (
        <p id={`${name}-description`} className="text-[11px] text-gray-400">{description}</p>
      )}
      {error && (
        <p id={`${name}-error`} role="alert" className="text-xs text-primary-hover">{error}</p>
      )}
    </div>
  );
}

/** What a control passes to aria-describedby, given what is showing below it. */
export const describedBy = (name: string, description?: string, error?: string) =>
  error ? `${name}-error` : description ? `${name}-description` : undefined;
