import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { key: string; count: number; lastRequest: bigint };
let store: Map<string, Row>;
let failNextCreateWithRace = false;
const rateLimitModel = {
  findUnique: async ({ where }: { where: { key: string } }) => {
    const r = store.get(where.key);
    return r ? { ...r } : null;
  },
  create: async ({ data }: { data: Row }) => {
    if (failNextCreateWithRace) {
      failNextCreateWithRace = false;
      store.set(data.key, { key: data.key, count: 1, lastRequest: data.lastRequest });
      throw Object.assign(new Error("unique"), { code: "P2002" });
    }
    store.set(data.key, { ...data });
  },
  updateMany: async ({
    where,
    data,
  }: {
    where: { key: string; lastRequest?: bigint; count?: { lt: number } };
    data: { count: number | { increment: number }; lastRequest?: bigint };
  }) => {
    const r = store.get(where.key);
    if (!r) return { count: 0 };
    if (where.lastRequest !== undefined && r.lastRequest !== where.lastRequest) return { count: 0 };
    if (where.count && !(r.count < where.count.lt)) return { count: 0 };
    r.count = typeof data.count === "number" ? data.count : r.count + data.count.increment;
    if (data.lastRequest !== undefined) r.lastRequest = data.lastRequest;
    return { count: 1 };
  },
};
vi.mock("../../src/server/db", () => ({ prisma: { get rateLimit() { return rateLimitModel; } } }));

import { rateLimit } from "../../src/server/rate-limit";

describe("rateLimit", () => {
  beforeEach(() => {
    store = new Map();
    failNextCreateWithRace = false;
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  });

  it("allows up to max and rejects max+1 with 429", async () => {
    for (let i = 0; i < 3; i++) await rateLimit("k", 60, 3);
    await expect(rateLimit("k", 60, 3)).rejects.toMatchObject({ status: 429, code: "RATE_LIMITED" });
  });

  it("keeps keys independent", async () => {
    for (let i = 0; i < 3; i++) await rateLimit("a", 60, 3);
    await expect(rateLimit("b", 60, 3)).resolves.toBeUndefined();
  });

  it("resets after the window", async () => {
    for (let i = 0; i < 3; i++) await rateLimit("k", 60, 3);
    vi.advanceTimersByTime(61_000);
    await expect(rateLimit("k", 60, 3)).resolves.toBeUndefined();
    expect(store.get("k")!.count).toBe(1);
  });

  it("survives a concurrent first-request race (unique violation) without erroring", async () => {
    failNextCreateWithRace = true;
    await expect(rateLimit("k", 60, 3)).resolves.toBeUndefined();
    expect(store.get("k")!.count).toBe(2);
  });

  it("rethrows non-unique errors from create", async () => {
    rateLimitModel.create = async () => {
      throw new Error("db down");
    };
    await expect(rateLimit("z", 60, 3)).rejects.toThrow("db down");
  });
});
