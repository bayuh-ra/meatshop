// Delivery zones service against a real Postgres (the Neon "test" branch).
// Everything created here hangs off two throwaway branches and is removed in afterAll.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import { HttpError } from '../../lib/http';
import { deliveryZoneSchema, updateDeliveryZoneSchema } from '../../schema/delivery-zone';
import { createDeliveryZone, listDeliveryZones, updateDeliveryZone } from '../delivery-zones';

const STAMP = Date.now().toString().slice(-6);
let branchA: string;
let branchB: string;

const admin: SessionUser = {
  id: '00000000-0000-4000-8000-000000000001', email: 'a@test.local', userType: 'admin', status: 'active', roleId: null, branchId: null, roleScope: 'all_branches',
};
const staffOfA = (): SessionUser => ({ ...admin, userType: 'branch_staff', roleScope: 'own_branch', branchId: branchA });

const input = (branchId: string, over: Record<string, unknown> = {}) =>
  deliveryZoneSchema.parse({ branchId, name: 'ZZ zone', radiusKm: 5, feeModel: 'distance', baseFeeCents: 4900, perKmCents: 1000, etaMins: 45, ...over });

async function status(p: Promise<unknown>): Promise<number> {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return (err as HttpError).status;
}

beforeAll(async () => {
  const make = (suffix: string) =>
    prisma.branch.create({
      data: { code: `DZ${STAMP}${suffix}`, name: `ZZ delivery-zones ${STAMP} ${suffix}`, phone: '09170000000', status: 'paused', deliveryEnabled: true, pickupEnabled: true },
      select: { id: true },
    });
  branchA = (await make('A')).id;
  branchB = (await make('B')).id;
});

afterAll(async () => {
  await prisma.deliveryZone.deleteMany({ where: { branchId: { in: [branchA, branchB] } } });
  await prisma.branch.deleteMany({ where: { id: { in: [branchA, branchB] } } });
  await prisma.$disconnect();
});

describe('delivery zones service against a real database', () => {
  it('creates a zone and lists it with numbers for km and centavos for money', async () => {
    const { id } = await createDeliveryZone(admin, input(branchA, { fromKm: 0, radiusKm: 4.5, freeAboveCents: 250000, minOrderCents: 50000 }));
    const row = (await listDeliveryZones(branchA)).find((z) => z.id === id);
    expect(row).toEqual({
      id, branchId: branchA, name: 'ZZ zone', fromKm: 0, radiusKm: 4.5, feeModel: 'distance', flatFeeCents: null,
      baseFeeCents: 4900, perKmCents: 1000, freeAboveCents: 250000, minOrderCents: 50000, etaMins: 45, isActive: true,
    });
  });

  it('lists only the asked branch', async () => {
    const { id } = await createDeliveryZone(admin, input(branchB, { name: 'ZZ other branch' }));
    expect((await listDeliveryZones(branchB)).map((z) => z.id)).toEqual([id]);
    expect((await listDeliveryZones(branchA)).map((z) => z.id)).not.toContain(id);
  });

  it('updates only what was sent, can switch a zone off and clear free-above', async () => {
    const { id } = await createDeliveryZone(admin, input(branchA, { name: 'ZZ edit', freeAboveCents: 100000 }));
    await updateDeliveryZone(admin, id, updateDeliveryZoneSchema.parse({ isActive: false, freeAboveCents: null }));
    const row = (await listDeliveryZones(branchA)).find((z) => z.id === id)!;
    expect(row).toMatchObject({ name: 'ZZ edit', isActive: false, freeAboveCents: null, baseFeeCents: 4900, fromKm: 0, minOrderCents: 0 });
  });

  it('rejects an update that would leave the ring or the fee rule invalid', async () => {
    const { id } = await createDeliveryZone(admin, input(branchA, { name: 'ZZ invalid edit' }));
    expect(await status(updateDeliveryZone(admin, id, { fromKm: 6 }))).toBe(400);
    expect(await status(updateDeliveryZone(admin, id, { feeModel: 'flat' }))).toBe(400);
  });

  it('keeps branch staff to their own branch', async () => {
    const own = await createDeliveryZone(staffOfA(), input(branchA, { name: 'ZZ own' }));
    await updateDeliveryZone(staffOfA(), own.id, { etaMins: 30 });
    expect(await status(createDeliveryZone(staffOfA(), input(branchB)))).toBe(403);
    const other = (await listDeliveryZones(branchB))[0];
    expect(await status(updateDeliveryZone(staffOfA(), other.id, { etaMins: 1 }))).toBe(404);
  });

  it('rejects an unknown branch and an unknown zone', async () => {
    expect(await status(createDeliveryZone(admin, input('00000000-0000-4000-8000-0000000000ff')))).toBe(400);
    expect(await status(updateDeliveryZone(admin, '00000000-0000-4000-8000-0000000000aa', { etaMins: 1 }))).toBe(404);
  });
});
