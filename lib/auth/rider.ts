import { findRiderByUserId } from "../../prisma/helper/rider-app";
import { HttpError } from "../http";
import { requireInternal, type SessionUser } from "./session";

export type RiderActor = {
  user: SessionUser;
  rider: NonNullable<Awaited<ReturnType<typeof findRiderByUserId>>>;
};

/**
 * The guard of every /api/rider/* route: a logged-in staff account that has a riders row.
 * Riders hold no order permissions; what they may touch is limited to their own orders.
 */
export async function requireRider(): Promise<RiderActor> {
  const user = await requireInternal();
  const rider = await findRiderByUserId(user.id);
  if (!rider) throw new HttpError(403, "FORBIDDEN", "This account is not a rider account");
  if (rider.status === "suspended") throw new HttpError(403, "FORBIDDEN", "Your rider account is suspended");
  return { user, rider };
}
