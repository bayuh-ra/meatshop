'use client';

import { useEffect } from 'react';
import { confirmLeave, setLeaveMessage } from '@/lib/leave-guard';

/** Asks before unsaved work is lost: closing or refreshing, links, browser Back, and menus that call confirmLeave(). */
export function useWarnBeforeLeaving(on: boolean, message: string) {
  useEffect(() => {
    if (!on) return;
    setLeaveMessage(message);
    // Back can't be cancelled, so it first lands on a copy of this page; from there we ask.
    const addCopy = () => window.history.pushState(window.history.state, '');
    addCopy();
    // One controller removes every listener at once, after the person agrees to leave.
    const ac = new AbortController();

    // Closing or refreshing the tab: only the browser's own box can do this, and it cannot be styled.
    window.addEventListener('beforeunload', (e) => e.preventDefault(), { signal: ac.signal });

    // A link click: hold the navigation, ask in the app's dialog, then follow the link if they agree.
    document.addEventListener(
      'click',
      (e) => {
        const link = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
        if (!link || link.getAttribute('target') === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        e.stopPropagation();
        void confirmLeave().then((ok) => {
          if (!ok) return;
          ac.abort(); // stop intercepting, then let the same link go through
          link.click();
        });
      },
      { capture: true, signal: ac.signal },
    );

    // Browser Back: we are on the copy; ask, and either go back for real or push the copy again to stay.
    window.addEventListener(
      'popstate',
      () => {
        void confirmLeave().then((ok) => {
          if (!ok) return addCopy();
          ac.abort();
          window.history.back();
        });
      },
      { signal: ac.signal },
    );

    return () => {
      setLeaveMessage(null);
      ac.abort();
    };
  }, [on, message]);
}
