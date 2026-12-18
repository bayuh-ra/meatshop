export type BranchStatus = 'active' | 'paused' | 'closed';

/** 'storage' = a location that only holds stock: no prices, never shown to customers. */
export type BranchType = 'store' | 'storage';

export type BranchRow = {
  id: string;
  code: string;
  name: string;
  type: BranchType;
  phone: string;
  email: string | null;
  openingHours: string | null;
  status: BranchStatus;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  pickupInstructions: string | null;
};
