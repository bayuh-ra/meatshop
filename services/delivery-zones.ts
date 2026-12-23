// Delivery zones of a branch. The route's requirePermission gates the action; this file keeps
// branch staff to their own branch. Zones are switched off (isActive), never deleted.
import type { SessionUser } from '../lib/auth/session';
import { branchWhere, canAccessBranch } from '../lib/rbac/branch';
import { zoneIssues, type DeliveryZoneInput, type UpdateDeliveryZoneInput } from '../schema/delivery-zone';
import type { DeliveryZoneRow, ZoneBranch } from '../types/delivery-zone';
import { findBranchById } from '../prisma/helper/branch';
import {
  findDeliveryZoneById,
  findDeliveryZones,
  findZoneBranches,
  insertDeliveryZone,
  updateDeliveryZoneRow,
} from '../prisma/helper/delivery-zone';
import { forbidden, invalid, notFound } from './access/shared';

type Found = NonNullable<Awaited<ReturnType<typeof findDeliveryZoneById>>>;

const toRow = ({ fromKm, radiusKm, ...z }: Found): DeliveryZoneRow => ({ ...z, fromKm: Number(fromKm), radiusKm: Number(radiusKm) });

/** Pass branchWhere(actor).branchId so branch staff see only their branch. */
export async function listDeliveryZones(branchId?: string): Promise<DeliveryZoneRow[]> {
  return (await findDeliveryZones(branchId)).map(toRow);
}

/** The branches the actor may set zones for. */
export async function listZoneBranches(actor: SessionUser): Promise<ZoneBranch[]> {
  const rows = await findZoneBranches(branchWhere(actor).branchId);
  return rows.map(({ address, ...b }) => ({
    ...b,
    lat: address ? Number(address.latitude) : null,
    lng: address ? Number(address.longitude) : null,
  }));
}

export async function createDeliveryZone(actor: SessionUser, input: DeliveryZoneInput): Promise<{ id: string }> {
  if (!canAccessBranch(actor, input.branchId)) throw forbidden('Not your branch');
  const branch = await findBranchById(input.branchId);
  if (!branch || branch.type !== 'store') throw invalid('branchId', 'Branch not found');
  return insertDeliveryZone({
    ...input,
    flatFeeCents: input.flatFeeCents ?? null,
    baseFeeCents: input.baseFeeCents ?? null,
    perKmCents: input.perKmCents ?? null,
    freeAboveCents: input.freeAboveCents ?? null,
  });
}

export async function updateDeliveryZone(actor: SessionUser, id: string, input: UpdateDeliveryZoneInput): Promise<{ id: string }> {
  const current = await findDeliveryZoneById(id);
  // Another branch's zone looks the same as a missing one.
  if (!current || !canAccessBranch(actor, current.branchId)) throw notFound('Delivery zone');
  const data = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as UpdateDeliveryZoneInput;
  const [issue] = zoneIssues({ ...toRow(current), ...data });
  if (issue) throw invalid(issue.field, issue.message);
  return updateDeliveryZoneRow(id, data);
}
