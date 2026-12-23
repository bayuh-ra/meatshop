// Database queries for delivery zones. The service in services/delivery-zones.ts shapes the data.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';

const ROW = {
  id: true,
  branchId: true,
  name: true,
  fromKm: true,
  radiusKm: true,
  feeModel: true,
  flatFeeCents: true,
  baseFeeCents: true,
  perKmCents: true,
  freeAboveCents: true,
  minOrderCents: true,
  etaMins: true,
  isActive: true,
} as const;

export function findDeliveryZones(branchId?: string) {
  return prisma.deliveryZone.findMany({
    where: branchId ? { branchId } : undefined,
    select: ROW,
    orderBy: [{ branchId: 'asc' }, { radiusKm: 'asc' }, { fromKm: 'asc' }],
  });
}

export function findDeliveryZoneById(id: string) {
  return prisma.deliveryZone.findUnique({ where: { id }, select: ROW });
}

export function insertDeliveryZone(data: Prisma.DeliveryZoneUncheckedCreateInput) {
  return prisma.deliveryZone.create({ data, select: { id: true } });
}

export function updateDeliveryZoneRow(id: string, data: Prisma.DeliveryZoneUncheckedUpdateInput) {
  return prisma.deliveryZone.update({ where: { id }, data, select: { id: true } });
}

/** Store branches still in use, with their address pin. */
export function findZoneBranches(branchId?: string) {
  return prisma.branch.findMany({
    where: { type: 'store', status: { not: 'closed' }, ...(branchId ? { id: branchId } : {}) },
    select: { id: true, code: true, name: true, deliveryEnabled: true, address: { select: { latitude: true, longitude: true } } },
    orderBy: { code: 'asc' },
  });
}
