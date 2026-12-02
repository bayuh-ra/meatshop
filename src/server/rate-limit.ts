import { prisma } from "./db";
import { HttpError } from "./http";

// Fixed-window limiter backed by the rate_limits table. The read-then-write runs in one
// transaction, which is sufficient for a single server process.
export async function rateLimit(key: string, windowSec: number, max: number): Promise<void> {
  const now = Date.now();
  const allowed = await prisma.$transaction(async (tx) => {
    const row = await tx.rateLimit.findUnique({ where: { key } });
    if (!row) {
      await tx.rateLimit.create({ data: { key, count: 1, lastRequest: BigInt(now) } });
      return true;
    }
    if (now - Number(row.lastRequest) > windowSec * 1000) {
      await tx.rateLimit.update({ where: { key }, data: { count: 1, lastRequest: BigInt(now) } });
      return true;
    }
    if (row.count >= max) return false;
    await tx.rateLimit.update({ where: { key }, data: { count: row.count + 1 } });
    return true;
  });
  if (!allowed) throw new HttpError(429, "RATE_LIMITED", "Too many attempts. Please try again later.");
}
