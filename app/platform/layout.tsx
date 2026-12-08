import { PlatformGuard } from '@/components/rbac/platform-guard';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PlatformGuard>{children}</PlatformGuard>;
}
