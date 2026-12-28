// What a customer is sent about their own order. An allow-list: staff ids, staff notes and the rider's contact
// details are never part of it. Dates are ISO strings, as they arrive over the API.
import type { Fulfillment, OrderStatus, PaymentMethod, PaymentStatus, PickStatus } from '../prisma/generated/enums';

export type CustomerOrderItem = {
  id: string;
  productName: string;
  quantity: number;
  soldByWeight: boolean;
  estWeightG: number | null;
  actualWeightG: number | null;
  unitPriceCents: number;
  lineSubtotalCents: number;
  cutName: string | null;
  cutFeeCents: number;
  note: string | null;
  pickStatus: PickStatus;
};

export type CustomerOrder = {
  id: string;
  number: string;
  fulfillment: Fulfillment;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  slot: string;
  deliveryAddress: { label: string | null; line: string; landmark: string | null } | null;
  subtotalCents: number;
  storeDiscountCents: number;
  specialDiscountCents: number;
  cutFeesCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  refundedCents: number;
  /** Given to the rider for a delivery, shown at the counter for a pickup. */
  pickupPin: string;
  cancelReason: string | null;
  placedAt: string;
  customerName: string;
  branch: { name: string; phone: string; address: string | null };
  /** Delivery orders with a rider that are still going to happen or happened. Never the surname or phone. */
  riderFirstName: string | null;
  /** Whether cancelling is still allowed right now. The cancel request checks it again. */
  canCancel: boolean;
  orderItems: CustomerOrderItem[];
  /** Status changes, oldest first. */
  orderEvents: { toStatus: OrderStatus | null; createdAt: string }[];
};
