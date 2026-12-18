import { expect, test, type APIRequestContext } from "@playwright/test";
import { adminCredentials, newUiContext, signedInAdminApi, loginStaffUi } from "./helpers";

// Run with `pnpm test:e2e:testdb` against `pnpm dev:testdb` (port 3101, Neon "test" branch), never production.

const API = "/api/admin/settings";
let admin: APIRequestContext;

test.beforeAll(async () => {
  adminCredentials();
  admin = await signedInAdminApi();
});

test.afterAll(async () => {
  // Leave the shared test branch as we found it.
  await admin.patch(API, { data: { key: "vatRate", value: 12 } });
});

test("admin saves a global setting through the API and reads it back", async () => {
  const save = await admin.patch(API, { data: { key: "vatRate", value: 13 } });
  expect(save.status(), await save.text()).toBe(200);
  expect((await save.json()).value).toBe(13);

  const res = await admin.get(API);
  expect(res.status()).toBe(200);
  const vat = (await res.json()).settings.find((s: { key: string }) => s.key === "vatRate");
  expect(vat.global).toBe(13);
  expect(vat.effective).toBe(13);
  expect(vat.managed).toBe(false);
});

test("the API rejects a value that does not match the setting type", async () => {
  const res = await admin.patch(API, { data: { key: "timeoutAction", value: "Explode" } });
  expect(res.status()).toBe(400);
});

test("the Settings page renders and a saved change survives a reload", async ({ browser }) => {
  const ctx = await newUiContext(browser);
  const { username, password } = adminCredentials();
  await loginStaffUi(ctx, username, password);
  const page = await ctx.newPage();
  await page.goto("/internal/admin/settings");

  // Scope toggle and a known setting are present.
  await expect(page.getByRole("button", { name: "Global" })).toBeVisible();
  await page.getByPlaceholder("Search all settings").fill("VAT rate");
  const input = page.getByLabel("VAT rate", { exact: true });
  await expect(input).toBeVisible();

  await input.fill("14");
  await input.blur();
  await expect(page.getByText("Setting saved", { exact: false })).toBeVisible();

  await page.reload();
  await page.getByPlaceholder("Search all settings").fill("VAT rate");
  await expect(page.getByLabel("VAT rate", { exact: true })).toHaveValue("14");
  await ctx.close();
});
