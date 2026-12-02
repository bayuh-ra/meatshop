import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { id: string; key: string; count: number; lastRequest: bigint };
let store: Map<string, Row>;
const tx = {
  rateLimit: {
    findUnique: async ({ where }: { where: { key: string } }) => store.get(where.key) ?? null,
    create: async ({ data }: { data: Omit<Row, "id"> }) => {
      store.set(data.key, { id: "x", ...data });
    },
    update: async ({ where, data }: { where: { key: string }; data: Partial<Row> }) => {
      store.set(where.key, { ...store.get(where.key)!, ...data });
    },
  },
};
vi.mock("../../src/server/db", () => ({
  prisma: { $transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) },
}));

import { rateLimit } from "../../src/server/rate-limit";

describe("rateLimit", () => {
  beforeEach(() => {
    store = new Map();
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
});
