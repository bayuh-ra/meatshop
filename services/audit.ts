import { prisma } from '../lib/db';
import { branchWhere } from '../lib/rbac/branch';
import type { SessionUser } from '../lib/auth/session';
import type { AuditEntry, AuditList } from '../types/audit';

export type { AuditEntry, AuditList } from '../types/audit';

const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 2000;

/**
 * The most recent audit entries the actor may see, newest first.
 * Admins and super admins see every branch; branch staff see only their own branch.
 * The screen filters and searches this window client-side; raise `limit` to look further back.
 */
export async function listAuditLogs(actor: SessionUser, opts?: { limit?: number }): Promise<AuditList> {
  const take = Math.min(Math.max(Math.trunc(opts?.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
  const rows = await prisma.auditLog.findMany({
    where: branchWhere(actor),
    orderBy: { createdAt: 'desc' },
    take,
    select: {
      id: true,
      action: true,
      entity: true,
      detail: true,
      branchId: true,
      oldValues: true,
      newValues: true,
      createdAt: true,
      user: { select: { name: true } },
      module: { select: { name: true } },
      branch: { select: { name: true } },
    },
  });

  const entries: AuditEntry[] = rows.map((r) => ({
    id: r.id,
    at: r.createdAt.toISOString(),
    user: r.user?.name ?? 'System',
    module: r.module?.name ?? '—',
    action: r.action,
    entity: r.entity,
    detail: r.detail ?? '',
    branchId: r.branchId,
    branchName: r.branch?.name ?? null,
    oldValues: r.oldValues ?? null,
    newValues: r.newValues ?? null,
  }));

  const users = Array.from(new Set(entries.map((e) => e.user))).sort();
  const modules = Array.from(new Set(entries.map((e) => e.module))).sort();
  return { entries, users, modules };
}
