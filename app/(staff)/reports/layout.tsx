import { StaffGuard } from '@/components/auth/staff-guard';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <StaffGuard>{children}</StaffGuard>;
}
