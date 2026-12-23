// What the rider app receives. Money is in cents; distance in km.
import type { OrderStatus, VehicleType } from '../prisma/generated/enums';
import type { RiderStatus } from './rider';

export type RiderMe = {
  id: string;
  name: string;
  phone: string | null;
  vehicle: VehicleType;
  plateNo: string;
  status: RiderStatus;
  navApp: 'google' | 'waze';
  branchName: string | null;
};

export type RiderJob = {
  id: string;
  number: string;
  status: OrderStatus;
  /** False while the job is still an offer waiting for Accept / Decline. */
  accepted: boolean;
  customerName: string;
  customerPhone: string;
  addressLine: string;
  /** Known for a saved address; null for a typed one. */
  barangayName: string | null;
  landmark: string | null;
  lat: number | null;
  lng: number | null;
  /** Straight-line distance from the branch, or null without both map pins. */
  km: number | null;
  branch: { name: string; address: string | null; lat: number | null; lng: number | null };
  items: { id: string; name: string; detail: string }[];
  /** True when the rider collects cash at the door. */
  cod: boolean;
  amountDueCents: number;
  payCents: number;
  coldChain: boolean;
  maxDeliveryMins: number;
  outForDeliveryAt: string | null;
  completedAt: string | null;
  failReason: string | null;
};

export type RiderTrip = { id: string; number: string; area: string; km: number | null; payCents: number; codCents: number; deliveredAt: string };

export type RiderEarnings = {
  /** Delivered trips of roughly the last week, newest first. */
  trips: RiderTrip[];
  codHeldCents: number;
  held: { id: string; number: string; cents: number; deliveredAt: string }[];
  remittedToday: { cents: number; receivedAt: string }[];
};
