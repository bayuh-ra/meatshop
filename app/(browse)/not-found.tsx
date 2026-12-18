import Link from 'next/link';
import { currentBranch } from './_lib/branch';

export default async function BrowseNotFound() {
  const branch = await currentBranch();
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center">
      <h1 className="text-lg font-semibold text-brand-ink">This item isn&apos;t available at {branch?.name ?? 'this branch'}</h1>
      <Link href="/" className="text-sm font-medium text-primary">Back to home</Link>
    </div>
  );
}
