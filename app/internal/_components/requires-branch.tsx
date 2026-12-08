'use client';

import { useStore } from '@/contexts/store';
import { EmptyState } from '@/components/common';
import { DashboardLayout } from './dashboard-layout';

/**
 * Wraps a demo page that cannot render without a branch in the demo store.
 * The demo records were removed, so until branches come from the database these pages show an empty state.
 */
export function requiresBranch(Page: () => React.ReactNode, title: string, eyebrow?: string) {
  return function RequiresBranch() {
    const s = useStore();
    if (s.branches.length === 0) {
      return (
        <DashboardLayout title={title} eyebrow={eyebrow}>
          <EmptyState title="No branch data yet" sub="This screen will show data once it is connected to the database." />
        </DashboardLayout>
      );
    }
    return <Page />;
  };
}
