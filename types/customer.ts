export type CustomerStatus = 'active' | 'suspended' | 'deactivated';

export type CustomerAddress = { id: string; label: string | null; line: string; isDefault: boolean };

export type CustomerRow = {
  /** The customer id (not the user id). */
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  username: string | null;
  email: string;
  emailVerified: boolean;
  mobile: string;
  status: CustomerStatus;
  /** LAP IT suspended this account; it cannot be reactivated here. */
  suspendedByPlatform: boolean;
  createdAt: string;
  walletBalanceCents: number;
  ordersCount: number;
  addresses: CustomerAddress[];
};
