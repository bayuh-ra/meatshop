import type { ReactNode } from 'react';
import { LABEL } from '@/app/internal/catalog/_components/form-styles';

/** Label above a control, error below. */
export function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className={LABEL}>{label}</span>
      <div className="mt-1">{children}</div>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
    </label>
  );
}
