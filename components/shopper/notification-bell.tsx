'use client';

// Header notification bell for logged-in customers: unread badge + a dropdown of
// recent notifications. Clicking one marks it read and opens the related order.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useMarkAllRead, useMarkNotificationRead, useNotifications, type NotificationRow } from '@/hooks/use-notifications';

export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { data } = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllRead();
  const items = data?.notifications ?? [];
  const unread = data?.unreadCount ?? 0;

  function openItem(n: NotificationRow) {
    if (!n.readAt) markRead.mutate(n.id);
    setOpen(false);
    router.push(n.orderId ? `/my-orders/${n.orderId}` : '/my-orders');
  }

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative w-10 h-10 rounded-lg flex items-center justify-center hover:bg-white/10"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
      >
        <Bell className="w-5 h-5" strokeWidth={1.75} />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#d6202a] border-2 border-brand-ink text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden />
          <div className="absolute right-0 mt-2 w-80 max-h-96 overflow-auto rounded-xl bg-white text-brand-ink shadow-lg border border-[#eadfd6] z-50">
            <div className="flex items-center justify-between px-4 py-2 border-b border-[#eadfd6] sticky top-0 bg-white">
              <span className="text-sm font-semibold">Notifications</span>
              {unread > 0 && (
                <button type="button" onClick={() => markAll.mutate()} className="text-xs text-primary hover:underline">
                  Mark all read
                </button>
              )}
            </div>
            {items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-stone-500 text-center">No notifications yet.</p>
            ) : (
              <ul>
                {items.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => openItem(n)}
                      className={cn('w-full text-left px-4 py-3 hover:bg-stone-50 border-b border-[#f0e8e0]', !n.readAt && 'bg-amber-50')}
                    >
                      <p className="text-sm font-medium">{n.title}</p>
                      <p className="text-xs text-stone-500">{n.body}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
