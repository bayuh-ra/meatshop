// Philippine regions, provinces, cities and barangays (psgc_* tables, filled by scripts/psgc-import.ts).
import { prisma } from '../../lib/db';

const PLACE = { code: true, name: true } as const;
const byName = { name: 'asc' } as const;

export function findRegions() {
  return prisma.psgcRegion.findMany({ select: PLACE, orderBy: byName });
}

export async function findRegionPlaces(regionCode: string) {
  const [provinces, cities] = await Promise.all([
    prisma.psgcProvince.findMany({ where: { regionCode }, select: PLACE, orderBy: byName }),
    prisma.psgcCity.findMany({ where: { regionCode }, select: { ...PLACE, provinceCode: true }, orderBy: byName }),
  ]);
  return { provinces, cities };
}

export function findBarangays(cityCode: string) {
  return prisma.psgcBarangay.findMany({ where: { cityCode }, select: PLACE, orderBy: byName });
}

/** A barangay with the city, province and region it belongs to. */
export function findBarangayPlace(code: string) {
  return prisma.psgcBarangay.findUnique({
    where: { code },
    select: { ...PLACE, city: { select: { ...PLACE, province: { select: PLACE }, region: { select: PLACE } } } },
  });
}
