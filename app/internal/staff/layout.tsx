import { StaffGuard } from '@/components/rbac/staff-guard';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <StaffGuard>{children}</StaffGuard>;
}
