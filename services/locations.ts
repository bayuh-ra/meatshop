// Locations that only hold stock, such as a warehouse. They share the branches table (type 'storage'), so receiving,
// transfers and counts work there, but they have no prices, are never shown to customers and don't count toward the plan's branches.
import type { SessionUser } from '../lib/auth/session';
import { HttpError } from '../lib/http';
import { prisma } from '../lib/db';
import type { LocationInput, UpdateLocationInput } from '../schema/branch';
import { countOpenTransfers, findBranchById, findLocationCodes, hasStock, insertBranch, lockPlanLimit, updateBranchRow } from '../prisma/helper/branch';
import { notFound } from './access/shared';
import { assertCanManageBranches, TX_OPTIONS } from './branches';
import { fillLocationProducts } from './product-rows';

const inUse = (message: string) => new HttpError(409, 'IN_USE', message);

export function createLocation(actor: SessionUser, input: LocationInput): Promise<{ id: string }> {
  assertCanManageBranches(actor);
  return prisma.$transaction(async (tx) => {
    await lockPlanLimit('location-codes', tx); // two saves at once never get the same code
    const used = (await findLocationCodes(tx)).map((c) => Number(/^LOC-(\d+)$/.exec(c)?.[1] ?? 0));
    const location = await insertBranch(
      { code: `LOC-${Math.max(0, ...used) + 1}`, name: input.name, type: 'storage', phone: '', status: 'active', deliveryEnabled: false, pickupEnabled: false },
      tx,
    );
    await fillLocationProducts(actor.id, location.id, tx);
    return location;
  }, TX_OPTIONS);
}

export function updateLocation(actor: SessionUser, id: string, input: UpdateLocationInput): Promise<{ id: string }> {
  assertCanManageBranches(actor);
  return prisma.$transaction(async (tx) => {
    const current = await findBranchById(id, tx);
    if (!current || current.type !== 'storage') throw notFound('Location');
    if (input.status === 'closed' && current.status !== 'closed') {
      // A closed location leaves the stock screens, so anything still there would be lost from sight.
      if (await hasStock(id, tx)) throw inUse('This location still has stock. Transfer it out first.');
      if (await countOpenTransfers(id, tx)) throw inUse('This location has a transfer that is not finished yet.');
    }
    const location = await updateBranchRow(id, input, tx);
    if (input.status === 'active' && current.status !== 'active') await fillLocationProducts(actor.id, id, tx);
    return location;
  }, TX_OPTIONS);
}
