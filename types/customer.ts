export type CustomerStatus = 'active' | 'suspended' | 'deactivated';

export type CustomerAddress = { id: string; label: string | null; line: string; isDefault: boolean };

/** What a logged-in customer sees about their own account. */
export type MyAccount = {
  /** The customer id (not the user id). */
  id: string;
  firstName: string;
  lastName: string;
  username: string | null;
  email: string;
  mobile: string;
  createdAt: string;
  /** Default address first. */
  addresses: (CustomerAddress & { landmark: string | null; lat: number; lng: number })[];
};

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

/** A customer as the staff new-order screen needs them. */
export type OrderCustomer = {
  id: string;
  name: string;
  mobile: string;
  addresses: { id: string; label: string | null; line: string; lat: number; lng: number }[];
};
