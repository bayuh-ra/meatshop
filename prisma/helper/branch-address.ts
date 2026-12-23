// The one address (with map pin) of a branch.
import type { Prisma } from '../generated/client';
import { prisma } from '../../lib/db';

export async function findBranchAddress(branchId: string) {
  const branch = await prisma.branch.findUnique({
    where: { id: branchId },
    select: {
      address: {
        select: {
          regionCode: true,
          provinceCode: true,
          cityCode: true,
          barangayCode: true,
          postalCode: true,
          streetAddress: true,
          landmark: true,
          latitude: true,
          longitude: true,
        },
      },
    },
  });
  return branch?.address ?? null;
}

/** Adds the branch's address, or changes the one it has. */
export function upsertBranchAddress(branchId: string, data: Omit<Prisma.AddressUncheckedCreateWithoutBranchInput, 'isDefault'>) {
  return prisma.branch.update({
    where: { id: branchId },
    data: { address: { upsert: { create: { ...data, isDefault: false }, update: data } } },
    select: { id: true },
  });
}
