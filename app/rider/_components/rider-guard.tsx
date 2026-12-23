import { HttpError } from '@/lib/http';
import { requireRider, type RiderActor } from '@/lib/auth/rider';
import { toMe } from '@/services/rider-app';
import { LogoutButton } from './logout-button';
import { RiderShell } from './rider-shell';
import { HEADING, card } from './ui';

/** Server gate of the rider website: only an account with a riders row gets the app. */
export async function RiderGuard({ children }: { children: React.ReactNode }) {
  let me: RiderActor;
  try {
    me = await requireRider();
  } catch (err) {
    if (!(err instanceof HttpError) || err.status !== 403) throw err;
    return (
      <div className="flex min-h-dvh flex-1 items-center justify-center bg-[#f5f1ec] p-4">
        <div className={`${card} w-full max-w-md p-6 text-center`}>
          <h1 className="text-2xl font-bold uppercase text-brand-ink" style={HEADING}>Riders only</h1>
          <p className="mt-2 text-sm text-stone-600">{err.message}. Log out, then log in with your rider account.</p>
          <LogoutButton className="mt-4 w-full" />
        </div>
      </div>
    );
  }
  return <RiderShell initial={toMe(me)}>{children}</RiderShell>;
}
