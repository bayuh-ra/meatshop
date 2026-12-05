// Tab bar shared by the Users & Roles pages (Users, Roles, Actions, Permissions).
// Server component: each tab shows only if the signed-in user may open that page.

import Link from 'next/link';
import { can } from '@/lib/rbac/can';
import type { SessionUser } from '@/lib/auth/session';
import { cn } from '@/lib/utils';

type TabKey = 'users' | 'roles' | 'actions' | 'permissions';

export async function AccessTabs({ actor, active }: { actor: SessionUser; active: TabKey }) {
  const [canUsers, canRoles] = await Promise.all([
    can(actor, 'users', 'read'),
    can(actor, 'roles', 'read'),
  ]);

  const tabs: { key: TabKey; label: string; href: string; show: boolean }[] = [
    { key: 'users', label: 'Users', href: '/internal/admin/users', show: canUsers },
    { key: 'roles', label: 'Roles', href: '/internal/admin/roles', show: canRoles },
    { key: 'actions', label: 'Actions', href: '/internal/admin/actions', show: canRoles },
    { key: 'permissions', label: 'Permissions', href: '/internal/admin/permissions', show: canRoles },
  ];
  const visible = tabs.filter((t) => t.show);
  if (visible.length < 2) return null;

  return (
    <nav aria-label="Users and roles" className="mb-4 flex gap-1 overflow-x-auto border-b border-[#e8ddd4]">
      {visible.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? 'page' : undefined}
          className={cn(
            '-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium',
            t.key === active
              ? 'border-[#c8151d] text-[#c8151d]'
              : 'border-transparent text-[#5b4f4b] hover:text-[#c8151d]',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
