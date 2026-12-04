import { prisma } from "./db";
import { HttpError } from "./http";

function isUniqueViolation(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";
}

// Fixed-window limiter backed by the rate_limits table. Every write is a single
// conditional/atomic statement (create, or updateMany with a guard), so concurrent
// requests neither error nor lose increments; a lost race just re-reads and retries.
export async function rateLimit(key: string, windowSec: number, max: number): Promise<void> {
  const windowMs = windowSec * 1000;
  for (let attempt = 0; attempt < 5; attempt++) {
    const now = Date.now();
    const row = await prisma.rateLimit.findUnique({ where: { key } });

    if (!row) {
      try {
        await prisma.rateLimit.create({ data: { key, count: 1, lastRequest: BigInt(now) } });
        return;
      } catch (err) {
        if (isUniqueViolation(err)) continue; // another request created it first
        throw err;
      }
    }

    if (now - Number(row.lastRequest) > windowMs) {
      const reset = await prisma.rateLimit.updateMany({
        where: { key, lastRequest: row.lastRequest },
        data: { count: 1, lastRequest: BigInt(now) },
      });
      if (reset.count === 1) return;
      continue;
    }

    if (row.count >= max) break;
    const inc = await prisma.rateLimit.updateMany({
      where: { key, lastRequest: row.lastRequest, count: { lt: max } },
      data: { count: { increment: 1 } },
    });
    if (inc.count === 1) return;
  }
  throw new HttpError(429, "RATE_LIMITED", "Too many attempts. Please try again later.");
}
