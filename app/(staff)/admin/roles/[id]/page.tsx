import { notFound } from 'next/navigation';
import { DashboardLayout } from '@/app/(staff)/_components/dashboard-layout';
import { RoleForm } from '@/app/(staff)/admin/roles/_components/role-form';
import { idSchema } from '@/schema/access';
import { getRoleEditorData } from '@/services/access/roles';
import { can } from '@/lib/rbac/can';
import { requireInternal } from '@/lib/auth/session';
import { HttpError } from '@/lib/http';

// /admin/roles/new creates a role; any other id edits that role.
export default async function RolePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireInternal();
  const { id } = await params;
  const isNew = id === 'new';
  if (!isNew && !idSchema.safeParse(id).success) notFound();

  if (!(await can(actor, 'roles', isNew ? 'create' : 'update'))) {
    return (
      <DashboardLayout title="Roles" eyebrow="Administration" hideBranch>
        <p className="rounded-lg border border-[#e8ddd4] bg-white p-6 text-sm text-[#5b4f4b]">You do not have permission to {isNew ? 'create' : 'edit'} roles.</p>
      </DashboardLayout>
    );
  }

  let data;
  try {
    data = await getRoleEditorData(actor, isNew ? null : id);
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) notFound();
    if (err instanceof HttpError && err.status === 403) {
      return (
        <DashboardLayout title="Roles" eyebrow="Administration" hideBranch>
          <p className="rounded-lg border border-[#e8ddd4] bg-white p-6 text-sm text-[#5b4f4b]">{err.message}</p>
        </DashboardLayout>
      );
    }
    throw err;
  }

  return (
    <DashboardLayout title={data.role?.name ?? 'New role'} eyebrow="Administration" hideBranch>
      <RoleForm
        key={data.role?.id ?? 'new'}
        role={data.role}
        modules={data.modules}
        actions={data.actions}
        permissions={data.permissions}
        grantableIds={data.grantableIds}
        lockedIds={data.lockedIds}
        scopes={data.scopes}
      />
    </DashboardLayout>
  );
}
