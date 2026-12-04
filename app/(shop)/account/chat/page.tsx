import { Suspense } from 'react';
import type { Metadata } from 'next';
import { RequireAuth } from '@/components/shopper/require-auth';
import { ChatPage } from '@/app/(shop)/_components/pages';

export const metadata: Metadata = { title: 'Support chat' };

export default function SupportChatPage() {
  return (
    <RequireAuth>
      <Suspense>
        <ChatPage />
      </Suspense>
    </RequireAuth>
  );
}
