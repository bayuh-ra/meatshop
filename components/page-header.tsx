import type { ReactNode } from 'react';

type Props = {
  /** Small line above the title, e.g. "3 branches". */
  eyebrow?: ReactNode;
  title: ReactNode;
  /** Button(s) on the right, e.g. Add. */
  action?: ReactNode;
  /** Short help text under the title. */
  description?: ReactNode;
};

/** Title block at the top of a back-office screen. */
export function PageHeader({ eyebrow, title, action, description }: Props) {
  return (
    <div className="mb-5">
      {eyebrow && <p className="text-xs md:text-sm font-semibold uppercase tracking-[0.12em] text-brand-accent">{eyebrow}</p>}
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display! text-4xl md:text-5xl font-bold uppercase leading-none text-brand-ink">{title}</h1>
        {action}
      </div>
      {description && <p className="mt-2 max-w-2xl text-sm text-brand-muted">{description}</p>}
    </div>
  );
}
