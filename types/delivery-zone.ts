import type { FeeModel } from '@/prisma/generated/enums';

/** Money is centavos; distances are km. */
export type DeliveryZoneRow = {
  id: string; branchId: string; name: string; fromKm: number; radiusKm: number; feeModel: FeeModel;
  flatFeeCents: number | null; baseFeeCents: number | null; perKmCents: number | null; freeAboveCents: number | null;
  minOrderCents: number; etaMins: number; isActive: boolean;
};

/** A store branch as the zone screen needs it. lat/lng are null until the branch has a mapped address. */
export type ZoneBranch = {
  id: string; code: string; name: string; deliveryEnabled: boolean; lat: number | null; lng: number | null;
};
