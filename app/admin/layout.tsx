import { StaffGuard } from '@/src/components/auth/StaffGuard';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <StaffGuard>{children}</StaffGuard>;
}
