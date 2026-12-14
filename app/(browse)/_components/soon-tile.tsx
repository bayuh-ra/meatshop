import type { LucideIcon } from 'lucide-react';

/** A feature that isn't built yet (Promos, Reorder, Track Order). Not a link. */
export function SoonTile({ label, icon: Icon }: { label: string; icon: LucideIcon }) {
  return (
    <div aria-label={`${label}, coming soon`} role="group"
      className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl bg-card p-2 text-center opacity-80 shadow-sm ring-1 ring-black/5">
      <span className="flex aspect-square w-full items-center justify-center rounded-lg bg-primary-soft text-primary">
        <Icon className="h-7 w-7" aria-hidden />
      </span>
      <span className="text-xs font-medium text-brand-ink">{label}</span>
      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Coming soon</span>
    </div>
  );
}
