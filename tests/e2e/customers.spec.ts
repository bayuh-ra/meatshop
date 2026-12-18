import { expect, test } from "@playwright/test";
import { PASSWORD, adminCredentials, loginStaffUi, markEmailVerified, newApi, newUiContext, signedInAdminApi } from "./helpers";

// One fixed customer, reused on every run so re-runs add no rows.
const FIXTURE = { username: "e2e.custfixture", email: "e2e-custfixture@example.test", password: PASSWORD };

async function ensureActiveFixture() {
  const api = await newApi();
  await api.post("/api/register", {
    data: { ...FIXTURE, confirmPassword: PASSWORD, firstName: "E2E", lastName: "Fixture", mobile: "09171234567" },
  }); // 201 the first time; later runs get a refusal and reuse the existing customer
  await markEmailVerified(FIXTURE.email);
  const admin = await signedInAdminApi();
  const { customers } = (await (await admin.get("/api/admin/customers")).json()) as { customers: { id: string; username: string; status: string }[] };
  const c = customers.find((x) => x.username === FIXTURE.username);
  expect(c, "fixture customer").toBeTruthy();
  if (c!.status !== "active") expect((await admin.patch(`/api/admin/customers/${c!.id}`, { data: { status: "active" } })).status()).toBe(200);
  await admin.dispose();
}

// Customers screen: an admin finds a customer, opens the profile, suspends and reactivates.
// Run against the test-branch server (E2E_BASE_URL=http://localhost:3101 with scripts/with-test-db.mjs).

test("admin suspends and reactivates a customer", async ({ browser }) => {
  test.setTimeout(120_000);
  await ensureActiveFixture();
  const customer = FIXTURE;
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);

  await page.goto("/internal/customers");
  await expect(page.getByRole("heading", { name: "Customers", exact: true })).toBeVisible();
  await page.getByLabel("Search customers").fill(customer.username);
  const row = page.getByRole("row", { name: new RegExp(customer.username) });
  await expect(row).toBeVisible();
  await expect(row.getByText("Active")).toBeVisible();

  await row.click();
  const profile = page.locator('[data-slot="sheet-content"]');
  await expect(profile.getByText(customer.email)).toBeVisible();
  await expect(profile.getByText("No orders yet.")).toBeVisible();

  await profile.getByRole("button", { name: "Suspend" }).click();
  await page.getByRole("dialog", { name: "Suspend this customer?" }).getByRole("button", { name: "Suspend" }).click();
  await expect(profile.getByRole("button", { name: "Reactivate" })).toBeVisible();
  await expect(profile.getByText("Suspended", { exact: true })).toBeVisible();

  // The suspended customer can no longer log in.
  const api = await newApi();
  const res = await api.post("/api/auth/sign-in/username", { data: { username: customer.username, password: customer.password } });
  expect(res.ok()).toBe(false);

  await profile.getByRole("button", { name: "Reactivate" }).click();
  await page.getByRole("dialog", { name: "Reactivate this customer?" }).getByRole("button", { name: "Reactivate" }).click();
  await expect(profile.getByRole("button", { name: "Suspend" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(row.getByText("Active")).toBeVisible();
  await context.close();
});
