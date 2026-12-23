import type { RiderStatus, VehicleType } from '@/prisma/generated/enums';

export type { RiderStatus, VehicleType };

/** One rider: the riders row joined with the login account. */
export type RiderRow = {
  id: string;
  userId: string;
  name: string;
  username: string | null;
  email: string;
  /** A rider cannot log in until the emailed link is clicked. */
  emailVerified: boolean;
  branchId: string | null;
  branchName: string | null;
  vehicle: VehicleType;
  plateNo: string;
  phone: string | null;
  /** 'suspended' whenever the login account is not active. */
  status: RiderStatus;
  navApp: string | null;
  createdAt: string;
};

export type RiderBranch = { id: string; name: string };
