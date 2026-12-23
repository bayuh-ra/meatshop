// COD remittance and payout statement data, as the API answers it. All money is centavos.

export type CodOrder = { orderId: string; number: string; cashCents: number; deliveredAt: string };

export type CodHolder = { riderId: string; heldCents: number; orderCount: number; since: string };

export type CodReceived = {
  id: string;
  riderId: string;
  riderName: string;
  amountCents: number;
  orderCount: number;
  note: string | null;
  receivedAt: string;
};

/** A delivered COD order whose cash was never recorded (staff marked it delivered). Not remittable. */
export type CodUnrecorded = {
  orderId: string;
  number: string;
  riderId: string | null;
  riderName: string | null;
  amountDueCents: number;
  deliveredAt: string | null;
};

export type CodOverview = { holders: CodHolder[]; remittedToday: CodReceived[]; unrecorded: CodUnrecorded[] };

export type PayoutRow = {
  riderId: string;
  trips: number;
  km: number;
  /** Trips x the per-trip base. The rest of payCents is distance pay. */
  baseCents: number;
  payCents: number;
  /** Trips on each day of the period, first day first. */
  days: number[];
};

export type PayoutStatement = { from: string; to: string; riders: PayoutRow[] };
