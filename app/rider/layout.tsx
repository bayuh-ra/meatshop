import type { Metadata, Viewport } from 'next';
import { StaffGuard } from '@/components/rbac/staff-guard';
import { RiderGuard } from '@/app/rider/_components/rider-guard';

// Rider website for Jovanne’s Meat Shop’s own riders (works on phone, tablet and desktop).
export const metadata: Metadata = {
  title: { default: 'Rider', template: '%s – Rider | Jovanne’s Meat Shop' },
};

// viewport-fit=cover so the top bar and bottom tab bar can respect phone safe areas.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#1a1a1a',
};

export default function RiderLayout({ children }: { children: React.ReactNode }) {
  return <StaffGuard allowRiders><RiderGuard>{children}</RiderGuard></StaffGuard>;
}
