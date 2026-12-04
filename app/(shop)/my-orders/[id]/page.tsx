import { Suspense } from 'react';
import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { OrderPage } from '@/app/(shop)/_components/pages';

export const metadata: Metadata = { title: 'Track order' };

export default async function OrderRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireAuth>
      <Suspense>
        <OrderPage id={id} />
      </Suspense>
    </RequireAuth>
  );
}
