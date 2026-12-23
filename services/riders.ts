// The shop's own riders. The route's requirePermission gates the action; this file keeps branch staff
// to their own branch. Riders are suspended, never deleted (orders and remittances refer to them).
import { auth } from '../lib/auth/auth';
import { createUserWithPassword } from '../lib/auth/create-user';
import type { SessionUser } from '../lib/auth/session';
import { HttpError } from '../lib/http';
import { canAccessBranch } from '../lib/rbac/branch';
import { VERIFIED_CALLBACK } from '../constants/auth';
import type { RiderInput, UpdateRiderInput } from '../schema/rider';
import type { RiderRow } from '../types/rider';
import { findBranchById } from '../prisma/helper/branch';
import { findRiderById, findRiderIdByUserId, findRiderRole, findRiders, updateRiderRow } from '../prisma/helper/rider';
import { forbidden, heldPermissionIds, invalid, notFound } from './access/shared';

type Found = NonNullable<Awaited<ReturnType<typeof findRiderById>>>;

const toRow = ({ user, createdAt, status, ...r }: Found): RiderRow => ({
  ...r,
  name: user.name,
  username: user.username,
  email: user.email,
  emailVerified: user.emailVerified,
  branchId: user.branchId,
  branchName: user.branch?.name ?? null,
  // A login suspended on the Users screen is a suspended rider too.
  status: user.status === 'active' ? status : 'suspended',
  createdAt: createdAt.toISOString(),
});

/** Pass branchWhere(actor).branchId so branch staff see only their branch. */
export async function listRiders(branchId?: string): Promise<RiderRow[]> {
  return (await findRiders(branchId)).map(toRow);
}

export async function createRider(actor: SessionUser, input: RiderInput): Promise<{ id: string }> {
  if (!canAccessBranch(actor, input.branchId)) throw forbidden('Not your branch');
  const branch = await findBranchById(input.branchId);
  if (!branch || branch.type !== 'store') throw invalid('branchId', 'Branch not found');

  const role = await findRiderRole();
  if (!role) throw new HttpError(409, 'CONFLICT', 'The Rider role is missing. Ask an administrator to restore it.');
  // Same rule as adding staff: nobody hands out permissions they do not hold themselves.
  const held = await heldPermissionIds(actor);
  if (held !== 'all' && role.rolePermissions.some((rp) => !held.has(rp.permissionId))) {
    throw forbidden('You cannot add a rider: the Rider role has permissions you do not hold yourself');
  }

  const { userId } = await createUserWithPassword({
    email: input.email,
    username: input.username,
    password: input.password,
    name: input.name,
    userType: 'branch_staff',
    roleId: role.id,
    branchId: input.branchId,
    createdById: actor.id,
    rider: { vehicle: input.vehicle, plateNo: input.plateNo, phone: input.phone ?? null, navApp: input.navApp ?? null },
  });

  // Same invite as staff: the verification email, which never contains the password.
  try {
    await auth.api.sendVerificationEmail({ body: { email: input.email, callbackURL: VERIFIED_CALLBACK } });
  } catch (err) {
    console.error('[riders] failed to send rider invite email', err);
  }
  return findRiderIdByUserId(userId);
}

export async function updateRider(actor: SessionUser, id: string, input: UpdateRiderInput): Promise<{ id: string }> {
  const current = await findRiderById(id);
  // Another branch's rider looks the same as a missing one.
  if (!current || !current.user.branchId || !canAccessBranch(actor, current.user.branchId)) throw notFound('Rider');

  const { status, ...fields } = input;
  const data: Record<string, unknown> = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));

  let account: Parameters<typeof updateRiderRow>[2];
  // 'offline' only means something for a suspended rider: it must not knock an active one offline.
  if (status === 'suspended' || (status === 'offline' && toRow(current).status === 'suspended')) {
    const { user, userId } = current;
    if (user.suspendedByPlatform) throw forbidden("Suspended by LAP IT. Only LAP IT can change this account's status.");
    if (user.status === 'deactivated') throw forbidden('This account was deactivated. Reactivate it on the Users screen.');
    if (userId === actor.id) throw forbidden('You cannot change your own status');
    data.status = status;
    account = { userId, expected: user.status, status: status === 'suspended' ? 'suspended' : 'active' };
  }

  if (!(await updateRiderRow(id, data, account))) {
    throw new HttpError(409, 'CONFLICT', 'The rider changed while you were editing. Reload and try again.');
  }
  return { id };
}
