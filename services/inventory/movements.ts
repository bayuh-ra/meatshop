// Inventory → Movements: the stock ledger of one branch, newest first, filtered on the server.
import type { SessionUser } from '../../lib/auth/session';
import { actorLabel } from '../../lib/actor-label';
import { manilaDayRange } from '../../lib/manila-date';
import { canAccessBranch } from '../../lib/rbac/branch';
import type { Prisma } from '../../prisma/generated/client';
import { findMovements } from '../../prisma/helper/inventory';
import type { MovementsQuery } from '../../schema/inventory';
import type { MovementRow } from '../../types/inventory';
import { otherBranchRead } from './levels';

/** Most rows one query returns. */
export const MOVEMENTS_LIMIT = 500;

function createdAtRange(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  if (from && to) return manilaDayRange(from, to);
  if (from) return { gte: manilaDayRange(from, from).gte };
  return { lt: manilaDayRange(to!, to!).lt };
}

export function toMovementRow(m: Awaited<ReturnType<typeof findMovements>>[number]): MovementRow {
  return {
    id: m.id,
    at: m.createdAt.toISOString(),
    productId: m.branchProduct.product.id,
    sku: m.branchProduct.product.sku,
    name: m.branchProduct.product.name,
    photoUrl: m.branchProduct.product.productImages[0]?.url ?? null,
    unit: m.branchProduct.product.unit,
    type: m.type,
    quantity: m.quantity,
    reason: m.reason,
    byName: actorLabel(m.user),
  };
}

export async function listMovements(actor: SessionUser, q: MovementsQuery): Promise<MovementRow[]> {
  if (!canAccessBranch(actor, q.branchId)) throw otherBranchRead();
  const createdAt = createdAtRange(q.from, q.to);
  const search = q.q?.trim();
  const type: Prisma.EnumMovementTypeFilter | undefined = q.type ? { equals: q.type, ...(q.hideSales ? { not: 'sale' } : {}) } : q.hideSales ? { not: 'sale' } : undefined;
  const rows = await findMovements(
    {
      branchProduct: {
        branchId: q.branchId,
        ...(search
          ? { product: { OR: (['name', 'sku', 'barcode'] as const).map((field) => ({ [field]: { contains: search, mode: 'insensitive' } })) } }
          : {}),
      },
      ...(type ? { type } : {}),
      ...(createdAt ? { createdAt } : {}),
    },
    MOVEMENTS_LIMIT,
  );
  return rows.map(toMovementRow);
}
