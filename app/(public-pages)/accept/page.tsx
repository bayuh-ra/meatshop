import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/session';
import { pagesOwedByUser, recordAcceptance } from '@/lib/pages/acceptance';

// Re-acceptance screen. Shown when a customer owes one or more required pages (see
// require-acceptance.ts). Lists the owed pages (each links to its readable text) and records
// acceptance of all of them at their current versions on one "I agree". Guests/staff and
// customers who owe nothing are bounced to home, so this page never loops with the gate.
export default async function AcceptPage() {
  const user = await getCurrentUser();
  if (!user || user.userType !== 'customer') redirect('/');
  const owed = await pagesOwedByUser(user.id);
  if (owed.length === 0) redirect('/');

  async function agree() {
    'use server';
    const current = await getCurrentUser();
    if (!current || current.userType !== 'customer') redirect('/');
    const pages = await pagesOwedByUser(current.id);
    await recordAcceptance(current.id, pages.map((p) => p.id));
    redirect('/');
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-brand-ink">We’ve updated our policies</h1>
        <p className="mt-1 text-sm text-[#6b5f5b]">Please review and accept these to keep shopping.</p>
      </div>
      <ul className="space-y-2">
        {owed.map((p) => (
          <li key={p.id} className="rounded-xl border border-[#eadfd6] bg-white px-4 py-3">
            <Link href={`/pages/${p.slug}`} className="font-semibold text-primary hover:underline">
              {p.title}
            </Link>
            <span className="block text-xs text-[#6b5f5b]">Version {p.currentVersion}</span>
          </li>
        ))}
      </ul>
      <form action={agree}>
        <button type="submit" className="min-h-11 w-full rounded-xl bg-primary font-semibold text-white hover:bg-primary-hover">
          I agree
        </button>
      </form>
    </div>
  );
}
