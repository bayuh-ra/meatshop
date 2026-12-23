'use client';

// Rider website shell: the logged-in rider, the job list, the online toggle, location pings,
// the sticky charcoal top bar (centre tabs on tablet/desktop) and the phone bottom tab bar.

import { createContext, useContext, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Briefcase, User, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { BrandLogo } from '@/components/brand';
import { riderErrorMessage, useRiderJobs, useRiderMe, useUpdateRiderMe } from '@/hooks/use-rider-app';
import { apiFetch } from '@/lib/api-client';
import type { RiderJob, RiderMe } from '@/types/rider-app';
import { initials } from './ui';
import { cn } from '@/lib/utils';

type RiderCtx = {
  rider: RiderMe;
  online: boolean;
  /** Accepted jobs: waiting for pickup, out for delivery, or failed and not yet reassigned. */
  active: RiderJob[];
  /** Jobs dispatch assigned that still need Accept / Decline. */
  offers: RiderJob[];
  loading: boolean;
  failed: boolean;
  toggleOnline: () => void;
};

const Ctx = createContext<RiderCtx | null>(null);
export function useRider() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useRider must be used inside RiderShell');
  return c;
}

const PING_MS = 60_000;

/** While online, sends the phone's position every minute (the server keeps the last one only). */
function useLocationPing(online: boolean) {
  useEffect(() => {
    if (!online || !navigator.geolocation) return;
    const ping = () => navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // A missed ping is replaced by the next one.
        void apiFetch('/api/rider/location', { method: 'POST', body: { lat: coords.latitude, lng: coords.longitude } }).catch(() => {});
      },
      () => {},
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 },
    );
    ping();
    const t = setInterval(ping, PING_MS);
    return () => clearInterval(t);
  }, [online]);
}

const TABS = [
  { href: '/rider', label: 'Jobs', icon: Briefcase },
  { href: '/rider/earnings', label: 'Earnings', icon: Wallet },
  { href: '/rider/profile', label: 'Profile', icon: User },
] as const;

function isTabActive(path: string, href: string) {
  return href === '/rider' ? path === '/rider' || path.startsWith('/rider/jobs') : path.startsWith(href);
}

export function RiderShell({ initial, children }: { initial: RiderMe; children: React.ReactNode }) {
  const path = usePathname() ?? '/rider';
  const { data: r } = useRiderMe(initial);
  const jobs = useRiderJobs();
  const update = useUpdateRiderMe();
  const online = r.status === 'online';
  useLocationPing(online);

  const active = (jobs.data ?? []).filter((j) => j.accepted);
  const offers = (jobs.data ?? []).filter((j) => !j.accepted);
  const onJobPage = path.startsWith('/rider/jobs/');
  const badge = offers.length;

  // Tell the rider about offers that arrived since the last refresh.
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!jobs.data) return;
    const ids = jobs.data.filter((j) => !j.accepted).map((j) => j.id);
    if (known.current && ids.some((id) => !known.current!.has(id))) toast.info('New job offer', { description: 'Open Jobs to answer it.' });
    known.current = new Set(ids);
  }, [jobs.data]);

  const toggleOnline = () => {
    update.mutate({ online: !online }, {
      onSuccess: () => toast.success(online ? 'You are offline' : 'You are online — waiting for jobs'),
      onError: (err) => toast.error(riderErrorMessage(err)),
    });
  };

  const value: RiderCtx = { rider: r, online, active, offers, loading: jobs.isPending, failed: jobs.isError, toggleOnline };

  return (
    <Ctx.Provider value={value}>
      <div className="flex min-h-dvh flex-1 flex-col bg-[#f5f1ec] text-brand-ink">
        {/* Sticky top bar */}
        <header className="sticky top-0 z-40 bg-brand-ink pt-[env(safe-area-inset-top)] text-white">
          <div className="mx-auto flex h-16 max-w-[1340px] items-center gap-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:gap-3 sm:px-6 md:h-20">
            {/* Left: logo, avatar, name */}
            <div className="flex min-w-0 flex-1 items-center gap-2.5 md:basis-0 lg:gap-3">
              <Link href="/rider" aria-label="Jobs" className="hidden shrink-0 sm:block">
                <BrandLogo className="h-11 w-auto rounded-md" />
              </Link>
              <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold">
                {initials(r.name)}
                <span className={cn('absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-brand-ink', online ? 'bg-green-500' : 'bg-stone-400')}
                  aria-label={online ? 'Online' : 'Offline'} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold leading-tight">{r.name}</p>
                <p className="flex items-center gap-1 truncate text-xs text-stone-300">
                  {r.plateNo}
                </p>
              </div>
            </div>

            {/* Centre: tablet/desktop navigation */}
            <nav aria-label="Rider" className="hidden shrink-0 items-center gap-1 md:flex">
              {TABS.map(({ href, label, icon: Icon }) => {
                const on = isTabActive(path, href);
                return (
                  <Link key={href} href={href} aria-current={on ? 'page' : undefined}
                    className={cn('flex h-12 items-center gap-2 rounded-lg px-3 text-base font-medium transition-colors lg:px-5',
                      on ? 'bg-white/10 font-semibold text-white' : 'text-stone-300 hover:bg-white/5 hover:text-white')}>
                    <Icon className="h-5 w-5" strokeWidth={1.75} /> {label}
                    {href === '/rider' && badge > 0 && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-white" aria-label={`${badge} new`}>{badge}</span>
                    )}
                  </Link>
                );
              })}
            </nav>

            {/* Right: online toggle */}
            <div className="flex shrink-0 items-center justify-end gap-2 md:flex-1 md:basis-0">
              <button type="button" onClick={toggleOnline} disabled={update.isPending} aria-pressed={online}
                title={online ? 'Tap to go offline' : 'Tap to go online'}
                className={cn('flex h-11 shrink-0 items-center gap-2 rounded-full p-1 text-sm font-semibold transition-colors disabled:opacity-70',
                  online ? 'bg-[#1f6b3f] pr-3.5 text-white hover:bg-[#195a35]' : 'flex-row-reverse bg-white/15 pl-3.5 text-stone-100 hover:bg-white/20')}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white">
                  <span className={cn('h-3 w-3 rounded-full', online ? 'bg-[#1f6b3f]' : 'bg-stone-400')} />
                </span>
                <span>{online ? 'Online' : 'Offline'}</span>
              </button>
            </div>
          </div>
        </header>

        <main className={cn('mx-auto w-full max-w-[1340px] flex-1 px-4 py-5 sm:px-6 md:py-7', !onJobPage && 'pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10')}>
          {children}
        </main>

        {/* Phone bottom tab bar (the job flow uses a pinned action bar instead) */}
        {!onJobPage && (
          <nav aria-label="Rider" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-[#eadfd6] bg-[#fffdfb] pb-[env(safe-area-inset-bottom)] md:hidden">
            {TABS.map(({ href, label, icon: Icon }) => {
              const on = isTabActive(path, href);
              return (
                <Link key={href} href={href} aria-current={on ? 'page' : undefined}
                  className={cn('relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-medium', on ? 'text-primary' : 'text-stone-500')}>
                  {on && <span className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-primary" />}
                  <span className="relative">
                    <Icon className="h-6 w-6" strokeWidth={1.75} />
                    {href === '/rider' && badge > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-[#fffdfb] bg-primary px-0.5 text-[10px] font-bold text-white">{badge}</span>
                    )}
                  </span>
                  {label}
                </Link>
              );
            })}
          </nav>
        )}

      </div>
    </Ctx.Provider>
  );
}
