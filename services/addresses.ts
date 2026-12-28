// A customer's address book, and the copy of an address that an order keeps. Another customer's
// address looks the same as a missing one. The API checks the customer session.
import type { SessionUser } from '../lib/auth/session';
import { addressLine } from '../lib/address-line';
import {
  deleteCustomerAddressRow,
  findCustomerAddress,
  findCustomerAddresses,
  findCustomerIdByUser,
  insertCustomerAddress,
  makeDefaultAddress,
  updateCustomerAddressRow,
  type CustomerAddressData,
} from '../prisma/helper/customer-address';
import { findBarangayPlace } from '../prisma/helper/place';
import type { CustomerAddressInput } from '../schema/customer-address';
import type { SavedCustomerAddress } from '../types/customer-address';
import { invalid, notFound } from './access/shared';

const missing = () => notFound('Address');

async function ownerId(customer: SessionUser): Promise<string> {
  const id = await findCustomerIdByUser(customer.id);
  if (!id) throw notFound('Customer');
  return id;
}

/** The columns to save. City, province and region come from the barangay, never from the client. */
async function toData(input: CustomerAddressInput): Promise<CustomerAddressData> {
  const barangay = await findBarangayPlace(input.barangayCode);
  if (!barangay) throw invalid('barangayCode', 'Choose a barangay from the list');
  const { city } = barangay;
  return {
    label: input.label ?? null,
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
  };
}

export async function listAddresses(customer: SessionUser): Promise<SavedCustomerAddress[]> {
  const rows = await findCustomerAddresses(await ownerId(customer));
  return rows.map((a) => ({
    id: a.id,
    label: a.label,
    line: addressLine(a),
    isDefault: a.isDefault,
    regionCode: a.regionCode,
    provinceCode: a.provinceCode,
    cityCode: a.cityCode,
    barangayCode: a.barangayCode,
    postalCode: a.postalCode,
    streetAddress: a.streetAddress,
    landmark: a.landmark ?? '',
    pin: { lat: Number(a.latitude), lng: Number(a.longitude) },
  }));
}

export async function createAddress(customer: SessionUser, input: CustomerAddressInput): Promise<{ id: string }> {
  const customerId = await ownerId(customer);
  return insertCustomerAddress(customerId, await toData(input));
}

export async function updateAddress(customer: SessionUser, id: string, input: CustomerAddressInput): Promise<{ id: string }> {
  const customerId = await ownerId(customer);
  if (!(await updateCustomerAddressRow(customerId, id, await toData(input)))) throw missing();
  return { id };
}

export async function setDefaultAddress(customer: SessionUser, id: string): Promise<{ id: string }> {
  if (!(await makeDefaultAddress(await ownerId(customer), id))) throw missing();
  return { id };
}

export async function deleteAddress(customer: SessionUser, id: string): Promise<{ id: string }> {
  if (!(await deleteCustomerAddressRow(await ownerId(customer), id))) throw missing();
  return { id };
}

/**
 * The copy of a saved address that goes into Order.deliveryAddress, so editing or deleting the address
 * later leaves the order as it was. `line`, `lat` and `lng` are what pricing, dispatch and the rider app read.
 */
export async function snapshotAddress(customerId: string, addressId: string) {
  const a = await findCustomerAddress(customerId, addressId);
  if (!a) throw missing();
  const lat = Number(a.latitude);
  const lng = Number(a.longitude);
  return {
    label: a.label ?? undefined,
    line: addressLine(a),
    regionCode: a.regionCode,
    regionName: a.regionName,
    provinceCode: a.provinceCode,
    provinceName: a.provinceName,
    cityCode: a.cityCode,
    cityName: a.cityName,
    barangayCode: a.barangayCode,
    barangayName: a.barangayName,
    postalCode: a.postalCode,
    streetAddress: a.streetAddress,
    landmark: a.landmark ?? undefined,
    latitude: lat,
    longitude: lng,
    lat,
    lng,
  };
}
