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

    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[href]');
      if (!link || link.getAttribute('target') === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (confirmLeave()) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onBack = () => {
      if (!confirmLeave()) return addCopy();
      window.removeEventListener('popstate', onBack);
      window.removeEventListener('beforeunload', onUnload);
      window.history.back();
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onBack);
    return () => {
      setLeaveMessage(null);
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onBack);
    };
  }, [on, message]);
}
