// A branch's address and map pin. Delivery distances, fees and dispatch routes are measured from the pin.
import type { SessionUser } from '../lib/auth/session';
import { findBranchById } from '../prisma/helper/branch';
import { findBranchAddress, upsertBranchAddress } from '../prisma/helper/branch-address';
import { findBarangayPlace } from '../prisma/helper/place';
import type { AddressInput } from '../schema/address';
import type { SavedAddress } from '../types/address';
import { invalid, notFound } from './access/shared';
import { assertCanManageBranches } from './branches';

export async function getBranchAddress(branchId: string): Promise<SavedAddress | null> {
  const row = await findBranchAddress(branchId);
  if (!row) return null;
  const { latitude, longitude, landmark, ...rest } = row;
  return { ...rest, landmark: landmark ?? '', pin: { lat: Number(latitude), lng: Number(longitude) } };
}

export async function saveBranchAddress(actor: SessionUser, branchId: string, input: AddressInput): Promise<{ id: string }> {
  assertCanManageBranches(actor);
  const branch = await findBranchById(branchId);
  if (!branch || branch.type === 'storage') throw notFound('Branch');
  const barangay = await findBarangayPlace(input.barangayCode);
  if (!barangay) throw invalid('barangayCode', 'Choose a barangay from the list');
  const { city } = barangay;
  return upsertBranchAddress(branchId, {
    regionCode: city.region.code,
    regionName: city.region.name,
    provinceCode: city.province?.code ?? null,
    provinceName: city.province?.name ?? null,
    cityCode: city.code,
    cityName: city.name,
    barangayCode: barangay.code,
    barangayName: barangay.name,
    postalCode: input.postalCode,
    streetAddress: input.streetAddress,
    landmark: input.landmark ?? null,
    latitude: input.pin.lat,
    longitude: input.pin.lng,
  });
}
