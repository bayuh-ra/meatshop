export type BranchStatus = "active" | "paused" | "closed";

export type BranchRow = {
  id: string;
  code: string;
  name: string;
  phone: string;
  email: string | null;
  openingHours: string | null;
  status: BranchStatus;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  pickupInstructions: string | null;
};
