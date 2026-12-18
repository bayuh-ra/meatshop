// Automatic item codes and deleting a product, against a real Postgres (the Neon "test" branch). The products made here are removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { nextItemCode } from '../../lib/item-code';
import { createProductSchema } from '../../schema/product';
import { receiveStock } from '../../services/inventory/receiving';
import { testSupplierId } from './test-supplier';
import { createProduct, deleteProduct } from '../../services/products';

const TAG = `ZZ code ${Date.now()}`;
let admin: SessionUser;
let categoryId: string;

const add = (n: number) =>
  createProduct(
    admin,
    createProductSchema.parse({ posName: `${TAG} ${n}`, name: `${TAG} ${n}`, categoryId, storage: 'fresh', unit: 'kg', price: '380' }),
  );

async function remove(ids: string[]) {
  const bps = (await prisma.branchProduct.findMany({ where: { productId: { in: ids } }, select: { id: true } })).map((b) => b.id);
  await prisma.auditLog.deleteMany({ where: { entityId: { in: [...bps, ...ids] } } });
  await prisma.branchProduct.deleteMany({ where: { productId: { in: ids } } });
  await prisma.productCategory.deleteMany({ where: { productId: { in: ids } } });
  await prisma.product.deleteMany({ where: { id: { in: ids } } });
}

beforeAll(async () => {
  const u = await prisma.user.findFirstOrThrow({ where: { userType: 'super_admin' }, select: { id: true, email: true, roleId: true } });
  admin = { id: u.id, email: u.email, userType: 'admin', status: 'active', roleId: u.roleId, branchId: null, roleScope: 'all_branches' };
  categoryId = (
    await prisma.category.create({
      data: { name: TAG, slug: TAG.toLowerCase().replaceAll(' ', '-'), sortOrder: 999 },
      select: { id: true },
    })
  ).id;
});

afterAll(async () => {
  await remove((await prisma.product.findMany({ where: { name: { startsWith: TAG } }, select: { id: true } })).map((p) => p.id));
  await prisma.category.delete({ where: { id: categoryId } });
  await prisma.$disconnect();
});

describe('automatic item codes', () => {
  it('gives three saves at once different codes, then reuses a deleted one', async () => {
    const expected = nextItemCode((await prisma.product.findMany({ select: { sku: true } })).map((p) => p.sku));
    const made = (await Promise.all([add(1), add(2), add(3)])).sort((a, b) => a.sku.localeCompare(b.sku));
    expect(new Set(made.map((m) => m.sku)).size).toBe(3);
    expect(made[0].sku).toBe(expected);

    await deleteProduct(admin, made[1].id);
    expect(await prisma.product.findUnique({ where: { id: made[1].id } })).toBeNull();
    expect(await prisma.branchProduct.count({ where: { productId: made[1].id } })).toBe(0);
    expect(await prisma.auditLog.findFirst({ where: { entityId: made[1].id, action: 'delete' } })).toMatchObject({
      userId: admin.id,
      entity: 'product',
      oldValues: { sku: made[1].sku, name: expect.stringContaining(TAG) },
    });
    expect((await add(4)).sku).toBe(made[1].sku);
    await prisma.auditLog.deleteMany({ where: { entityId: made[1].id } });
  });

  it('keeps a product that has a delivery', async () => {
    const p = await add(5);
    const bp = await prisma.branchProduct.findFirstOrThrow({ where: { productId: p.id }, select: { id: true, branchId: true } });
    const r = await receiveStock(admin, {
      branchId: bp.branchId,
      supplierId: await testSupplierId(),
      receiptNo: 'DEL-TEST',
      receivedAt: new Date().toISOString(),
      lines: [
        {
          branchProductId: bp.id,
          quantity: '1',
          unitCost: '10',
          expiryDate: new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10),
        },
      ],
    });
    try {
      await expect(deleteProduct(admin, p.id)).rejects.toMatchObject({
        status: 409,
        code: 'IN_USE',
        message: expect.stringContaining('1 delivery and 1 stock movement'),
      });
      expect(await prisma.branchProduct.count({ where: { productId: p.id } })).toBeGreaterThan(0);
    } finally {
      await prisma.inventoryMovement.deleteMany({ where: { branchProductId: bp.id } });
      await prisma.inventoryBatch.deleteMany({ where: { branchProductId: bp.id } });
      await prisma.receivingLine.deleteMany({ where: { branchProductId: bp.id } });
      await prisma.receiving.delete({ where: { id: r.id } });
    }
  });
});
