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
