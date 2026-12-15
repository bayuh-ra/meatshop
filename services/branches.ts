// Branch rules: who may add or edit branches, and the platform owner's plan limit.
import type { SessionUser } from '../lib/auth/session';
import { HttpError } from '../lib/http';
import { prisma } from '../lib/db';
import type { BranchInput, UpdateBranchInput } from '../schema/branch';
import type { BranchRow } from '../types/branch';
import {
  countOpenBranches,
  findBranchById,
  findBranches,
  findPlanLimit,
  insertBranch,
  lockPlanLimit,
  updateBranchRow,
} from '../prisma/helper/branch';
import { fillBranchProducts } from './product-rows';
import { actorRank, forbidden, isUniqueViolation, notFound, SCOPE_RANK } from './access/shared';

const LIMIT_KEY = 'branches';
/** Opening a branch also adds its row for every product, which can take a moment. */
export const TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 };

export async function listBranches(): Promise<BranchRow[]> {
  return findBranches();
}

// Branches are shared by the whole shop, so only all-branch admins (admin, super admin) change them.
export function assertCanManageBranches(actor: SessionUser): void {
  if (actorRank(actor) < SCOPE_RANK.all_branches) throw forbidden('Only an all-branches admin can add or edit branches');
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Throws 409 PLAN_LIMIT when one more open branch would go over the plan. No limit row = no limit. */
async function assertUnderLimit(tx: Tx): Promise<void> {
  // Queue behind any other branch save, so the count below includes its new branch.
  await lockPlanLimit(LIMIT_KEY, tx);
  const limit = await findPlanLimit(LIMIT_KEY, tx);
  if (!limit) return;
  if ((await countOpenBranches(tx)) >= limit.value) {
    throw new HttpError(409, 'PLAN_LIMIT', `Plan limit reached: ${limit.value} branch(es). Ask the platform owner to raise it.`);
  }
}

const duplicate = () => new HttpError(409, 'DUPLICATE', 'A branch with this code already exists', { code: ['Already exists'] });

export async function createBranch(actor: SessionUser, input: BranchInput): Promise<{ id: string }> {
  assertCanManageBranches(actor);
  try {
    return await prisma.$transaction(async (tx) => {
      if (input.status !== 'closed') await assertUnderLimit(tx);
      const branch = await insertBranch(
        {
          code: input.code,
          name: input.name,
          phone: input.phone,
          email: input.email ?? null,
          openingHours: input.openingHours ?? null,
          status: input.status,
          deliveryEnabled: input.deliveryEnabled,
          pickupEnabled: input.pickupEnabled,
          pickupInstructions: input.pickupInstructions ?? null,
        },
        tx,
      );
      if (input.status === 'active') await fillBranchProducts(actor.id, branch.id, tx);
      return branch;
    }, TX_OPTIONS);
  } catch (err) {
    if (isUniqueViolation(err)) throw duplicate();
    throw err;
  }
}

export async function updateBranch(actor: SessionUser, id: string, input: UpdateBranchInput): Promise<{ id: string }> {
  assertCanManageBranches(actor);
  try {
    return await prisma.$transaction(async (tx) => {
      const current = await findBranchById(id, tx);
      if (!current || current.type === 'storage') throw notFound('Branch'); // locations: services/locations.ts
      // Re-opening a closed branch adds one to the count, like a new branch.
      if (current.status === 'closed' && input.status !== undefined && input.status !== 'closed') await assertUnderLimit(tx);
      const data: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input)) if (v !== undefined) data[k] = v;
      // null clears an optional field (see updateBranchSchema).
      const branch = await updateBranchRow(id, data, tx);
      if (input.status === 'active' && current.status !== 'active') await fillBranchProducts(actor.id, id, tx);
      return branch;
    }, TX_OPTIONS);
  } catch (err) {
    if (isUniqueViolation(err)) throw duplicate();
    throw err;
  }
}
