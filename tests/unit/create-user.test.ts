import { beforeEach, describe, expect, it, vi } from "vitest";

const tx = {
  user: { create: vi.fn() },
  account: { create: vi.fn() },
  customer: { create: vi.fn() },
};
const transaction = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx));

vi.mock("../../lib/db", () => ({ prisma: { $transaction: (fn: never) => transaction(fn) } }));

import { createUserWithPassword } from "../../lib/auth/create-user";
import { HttpError } from "../../lib/http";

describe("createUserWithPassword", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates user, credential account and customer in one transaction", async () => {
    const { userId } = await createUserWithPassword({
      email: "  Ana@Shop.COM ",
      username: " Ana.Cruz ",
      password: "Correct-horse-9",
      name: "Ana Cruz",
      userType: "customer",
      customer: { firstName: "Ana", lastName: "Cruz", mobile: "+639171234567" },
    });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(tx.user.create.mock.calls[0][0].data).toMatchObject({ id: userId, email: "ana@shop.com", username: "ana.cruz", status: "active" });
    const acct = tx.account.create.mock.calls[0][0].data;
    expect(acct).toMatchObject({ userId, providerId: "credential", accountId: userId });
    expect(acct.password.startsWith("$argon2id$")).toBe(true);
    expect(tx.customer.create.mock.calls[0][0].data).toMatchObject({ userId, firstName: "Ana" });
  });

  it("skips the customer row when none is given", async () => {
    await createUserWithPassword({ email: "s@x.com", username: "sam.s", password: "Correct-horse-9", name: "S", userType: "branch_staff" });
    expect(tx.customer.create).not.toHaveBeenCalled();
  });

  it("maps a unique-email violation to EMAIL_TAKEN 409", async () => {
    tx.user.create.mockRejectedValueOnce(Object.assign(new Error("dup"), { code: "P2002" }));
    const err = await createUserWithPassword({
      email: "a@b.com",
      username: "ana.b",
      password: "Correct-horse-9",
      name: "A",
      userType: "customer",
    }).catch((e) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({ status: 409, code: "EMAIL_TAKEN" });
  });
});
