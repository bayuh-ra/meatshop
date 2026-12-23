// A branch's address and map pin, against a real Postgres (the Neon "test" branch).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { prisma } from '../../lib/db';
import type { SessionUser } from '../../lib/auth/session';
import type { AddressInput } from '../../schema/address';
import { getBranchAddress, saveBranchAddress } from '../branch-address';
import { listZoneBranches } from '../delivery-zones';

const CODE = `BA${Date.now().toString().slice(-6)}`;
let branchId: string;
let storageId: string;
let input: AddressInput;
let cityCode: string;

const session = (userType: SessionUser['userType'], roleScope: SessionUser['roleScope'] = null): SessionUser => ({
  id: '00000000-0000-4000-8000-0000000000aa',
  email: '',
  userType,
  status: 'active',
  roleId: null,
  branchId: null,
  roleScope,
});
const admin = session('admin', 'all_branches');
const addressId = async () => (await prisma.branch.findUniqueOrThrow({ where: { id: branchId }, select: { addressId: true } })).addressId;

beforeAll(async () => {
  const barangay = await prisma.psgcBarangay.findFirstOrThrow();
  cityCode = barangay.cityCode;
  input = {
    barangayCode: barangay.code,
    postalCode: '8002',
    streetAddress: 'ZZ Rizal Ave',
    landmark: 'Near the market',
    pin: { lat: 6.7497, lng: 125.3572 },
  };
  const branch = (code: string, type: 'store' | 'storage') =>
    prisma.branch.create({
      data: { code, name: `ZZ address ${code}`, type, phone: '09170000000', status: 'active', deliveryEnabled: true, pickupEnabled: true },
      select: { id: true },
    });
  branchId = (await branch(`${CODE}B`, 'store')).id;
  storageId = (await branch(`${CODE}S`, 'storage')).id;
});
afterAll(async () => {
  const id = await addressId();
  await prisma.branch.deleteMany({ where: { id: { in: [branchId, storageId] } } });
  if (id) await prisma.address.delete({ where: { id } });
  await prisma.$disconnect();
});

describe('branch address', () => {
  it('is empty at first, and only an all-branches admin may set it', async () => {
    expect(await getBranchAddress(branchId)).toBeNull();
    await expect(saveBranchAddress(session('branch_staff', 'own_branch'), branchId, input)).rejects.toMatchObject({ status: 403 });
    expect(await addressId()).toBeNull();
  });

  it('refuses a barangay that does not exist, on its field', async () => {
    await expect(saveBranchAddress(admin, branchId, { ...input, barangayCode: 'nope' })).rejects.toMatchObject({
      status: 400,
      fields: { barangayCode: expect.any(Array) },
    });
    expect(await addressId()).toBeNull();
  });

  it('gives the branch its pin, with the city and region taken from the barangay', async () => {
    await saveBranchAddress(admin, branchId, input);
    expect(await getBranchAddress(branchId)).toMatchObject({ ...input, cityCode });
    expect((await listZoneBranches(admin)).find((b) => b.id === branchId)).toMatchObject(input.pin);
  });

  it('changes the same address on a second save, and clears an emptied landmark', async () => {
    const first = await addressId();
    await saveBranchAddress(admin, branchId, { ...input, landmark: undefined, pin: { lat: 6.76, lng: 125.36 } });
    expect(await addressId()).toBe(first);
    expect(await getBranchAddress(branchId)).toMatchObject({ landmark: '', pin: { lat: 6.76, lng: 125.36 } });
  });

  it('refuses a storage location and an unknown branch', async () => {
    await expect(saveBranchAddress(admin, storageId, input)).rejects.toMatchObject({ status: 404 });
    await expect(saveBranchAddress(admin, '00000000-0000-4000-8000-0000000000bb', input)).rejects.toMatchObject({ status: 404 });
  });
});
