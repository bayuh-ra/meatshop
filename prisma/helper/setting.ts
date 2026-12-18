// Shop-wide settings (settings rows without a branch).
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';

export async function findShopSetting(key: string): Promise<Prisma.JsonValue | null> {
  return (await prisma.setting.findFirst({ where: { key, branchId: null }, select: { value: true } }))?.value ?? null;
}

/** Saves a shop-wide setting. The lock keeps two first saves from making two rows: the unique key ignores rows without a branch. */
export function saveShopSetting(key: string, value: Prisma.InputJsonValue, updatedById: string): Promise<void> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'setting:' + key}))`;
    const { count } = await tx.setting.updateMany({ where: { key, branchId: null }, data: { value, updatedById } });
    if (!count) await tx.setting.create({ data: { key, value, updatedById } });
  });
}

/** One setting value: a branch override when branchId is given, otherwise the shop-wide row. Null when unset. */
export async function findSettingValue(key: string, branchId: string | null): Promise<Prisma.JsonValue | null> {
  return (await prisma.setting.findFirst({ where: { key, branchId }, select: { value: true } }))?.value ?? null;
}

/** Every stored row for the shop and, when branchId is given, that branch — one query for the whole page. */
export function listSettingRows(branchId: string | null): Promise<{ key: string; branchId: string | null; value: Prisma.JsonValue }[]> {
  const where: Prisma.SettingWhereInput = branchId ? { OR: [{ branchId: null }, { branchId }] } : { branchId: null };
  return prisma.setting.findMany({ where, select: { key: true, branchId: true, value: true } });
}

/** Saves a branch override. branchId is always a real branch, so the [key, branchId] unique upserts cleanly. */
export function saveBranchSetting(key: string, value: Prisma.InputJsonValue, branchId: string, updatedById: string): Promise<unknown> {
  return prisma.setting.upsert({
    where: { key_branchId: { key, branchId } },
    update: { value, updatedById },
    create: { key, branchId, value, updatedById },
  });
}

/** Removes a branch override so the branch inherits the shop-wide value again. */
export function deleteBranchSetting(key: string, branchId: string): Promise<unknown> {
  return prisma.setting.deleteMany({ where: { key, branchId } });
}

/** Writes one audit_logs row under the Settings module. The setting key lives in `detail` (entityId is a UUID column). */
export async function writeSettingAudit(data: {
  userId: string;
  action: string;
  branchId: string | null;
  detail: string;
  oldValues: Prisma.InputJsonValue | null;
  newValues: Prisma.InputJsonValue | null;
}): Promise<void> {
  const moduleId = (await prisma.module.findUnique({ where: { key: 'settings' }, select: { id: true } }))?.id ?? null;
  await prisma.auditLog.create({
    data: {
      userId: data.userId,
      moduleId,
      action: data.action,
      entity: 'setting',
      branchId: data.branchId,
      detail: data.detail,
      oldValues: data.oldValues ?? undefined,
      newValues: data.newValues ?? undefined,
    },
  });
}
