import { expect, test, type APIRequestContext } from "@playwright/test";
import { adminCredentials, newUiContext, signedInAdminApi, loginStaffUi } from "./helpers";

// Run with `pnpm test:e2e:testdb` against `pnpm dev:testdb` (port 3101, Neon "test" branch), never production.

let admin: APIRequestContext;

test.beforeAll(async () => {
  adminCredentials();
  admin = await signedInAdminApi();
});

test("admin can read the audit log API and it returns the real shape", async () => {
  const res = await admin.get("/api/admin/audit?limit=50");
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(Array.isArray(body.entries)).toBe(true);
  expect(Array.isArray(body.users)).toBe(true);
  expect(Array.isArray(body.modules)).toBe(true);
  expect(body.entries.length).toBeLessThanOrEqual(50);
  // Entries that exist carry the joined display fields.
  for (const e of body.entries.slice(0, 5)) {
    expect(typeof e.id).toBe("string");
    expect(typeof e.at).toBe("string");
    expect(typeof e.user).toBe("string");
    expect(typeof e.module).toBe("string");
    expect(typeof e.action).toBe("string");
  }
});

test("the Audit Log page renders for an admin", async ({ browser }) => {
  const ctx = await newUiContext(browser);
  const { username, password } = adminCredentials();
  await loginStaffUi(ctx, username, password);
  const page = await ctx.newPage();
  await page.goto("/internal/admin/audit");
  await expect(page.getByText("Entries are immutable", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Export CSV" })).toBeVisible();
  await expect(page.getByRole("combobox").filter({ hasText: "All modules" })).toBeVisible();
  await ctx.close();
});
