'use client';

// Small client wrappers for routes that read the query string (?placed=, ?c=).

import { useSearchParams } from 'next/navigation';
import { moduleOn } from '@/lib/platform';
import { useShop } from '@/components/shopper/shared';
import { TrackScreen } from '@/components/shopper/order-screens';
import { ChatScreen, HelpScreen } from '@/components/shopper/account-screens';

/** /my-orders/[id] — tracking. */
export function OrderPage({ id }: { id: string }) {
  return <TrackScreen orderId={id} />;
}

/** In-app chat exists only with the Support module (Phase 2); otherwise the help page with "Call the branch". */
export function ChatPage() {
  const { s } = useShop();
  const convId = useSearchParams().get('c') ?? undefined;
  return moduleOn(s, 'support') ? <ChatScreen key={convId ?? 'support'} convId={convId} /> : <HelpScreen />;
}
