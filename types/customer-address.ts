import type { SavedAddress } from './address';

/** One entry of a customer's address book. */
export type SavedCustomerAddress = SavedAddress & {
  id: string;
  label: string | null;
  /** The address on one line. */
  line: string;
  isDefault: boolean;
};
