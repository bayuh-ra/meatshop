import type { LucideIcon } from 'lucide-react';

/** A feature that isn't built yet (Promos, Reorder, Track Order). Not a link. */
export function SoonTile({ label, icon: Icon }: { label: string; icon: LucideIcon }) {
  return (
    <div
      aria-label={`${label}, coming soon`}
      role="group"
      className="flex min-w-0 flex-col items-center gap-0.5 rounded-xl border border-border px-1 py-3 text-center md:min-h-15 md:flex-row md:gap-2 md:px-3 md:py-0 xl:gap-3 xl:px-4 md:text-left"
    >
      <Icon className="mb-1 h-6 w-6 shrink-0 text-primary md:mb-0" aria-hidden />
      <span className="text-sm font-semibold text-brand-ink md:flex-1 md:whitespace-nowrap xl:text-base">{label}</span>
      <span className="text-xs text-brand-ink/70 md:text-[13px]">Coming soon</span>
    </div>
  );
}
