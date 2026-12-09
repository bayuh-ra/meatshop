import { expect, test } from "@playwright/test";
import {
  PASSWORD, adminCredentials, loginApi, newApi, newUiContext, platformCredentials, roleIdByName, signedInAdminApi, uniqueEmail, uniqueUsername,
} from "./helpers";

// LAP IT's platform console lives at /platform and is kept apart from the meat shop's /internal.

test.beforeAll(() => {
  adminCredentials();
  platformCredentials();
});

async function loginAt(browser: import("@playwright/test").Browser, path: string, username: string, password: string, button: string) {
  const page = await (await newUiContext(browser)).newPage();
  await page.goto(path);
  await page.locator('input[name="username"]').fill(username);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: button }).click();
  return page;
}

test("LAP IT logs in at /platform/login and lands on the platform", async ({ browser }) => {
  const { username, password } = platformCredentials();
  const page = await loginAt(browser, "/platform/login", username, password, "Platform login");
  await page.waitForURL((u) => u.pathname === "/platform");
  await expect(page.getByRole("link", { name: "Module Control" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /LAP IT Owner \(demo\)/ })).toHaveCount(0);

  // The shop's back office sends the platform account back to /platform.
  await page.goto("/internal/dashboard");
  await page.waitForURL((u) => u.pathname === "/platform");
  await page.context().close();
});

test("the staff login refuses the LAP IT account", async ({ browser }) => {
  const { username, password } = platformCredentials();
  const page = await loginAt(browser, "/internal/login", username, password, "Staff login");
  await expect(page.getByText("LAP IT accounts log in at /platform/login.")).toBeVisible();
  await page.context().close();
});

test("the platform login refuses the shop's admin", async ({ browser }) => {
  const { username, password } = adminCredentials();
  const page = await loginAt(browser, "/platform/login", username, password, "Platform login");
  await expect(page.getByText("This login is for LAP IT only.")).toBeVisible();
  await page.context().close();
});

test("the shop's admin cannot open /platform", async ({ browser }) => {
  const { username, password } = adminCredentials();
  const page = await loginAt(browser, "/internal/login", username, password, "Staff login");
  await page.waitForURL("**/internal/dashboard");
  await page.goto("/platform/modules");
  await expect(page).toHaveURL(/\/unauthorized$/);
  await page.context().close();
});

test("the LAP IT account gets 403 from the shop's admin APIs", async () => {
  const { username, password } = platformCredentials();
  const api = await newApi();
  await loginApi(api, username, password);
  expect((await api.get("/api/admin/users")).status()).toBe(403);
  expect((await api.post("/api/admin/cuts", { data: {} })).status()).toBe(403);
  await api.dispose();
});

test("logged out, /platform sends you to the platform login", async ({ browser }) => {
  const page = await (await newUiContext(browser)).newPage();
  await page.goto("/platform/limits");
  await expect(page).toHaveURL(/\/platform\/login\?next=%2Fplatform%2Flimits$/);
  await page.context().close();
});

test("an Admin suspended by LAP IT stays suspended until LAP IT reactivates it", async () => {
  // The shop's admin adds a second Admin account.
  const shop = await signedInAdminApi();
  const roleId = await roleIdByName(shop, "Admin");
  const created = await shop.post("/api/admin/users", {
    data: { email: uniqueEmail("locked"), username: uniqueUsername("locked"), name: "E2E Locked Admin", password: PASSWORD, userType: "admin", roleId },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };

  const lap = await newApi();
  const { username, password } = platformCredentials();
  await loginApi(lap, username, password);
  const lapStatus = (status: string) => lap.patch(`/api/admin/platform/client-admins/${id}`, { data: { status } });

  expect((await lapStatus("suspended")).status()).toBe(200);

  // The shop can no longer reactivate or deactivate it, and the Users list shows the lock.
  const reactivate = await shop.patch(`/api/admin/users/${id}`, { data: { status: "active" } });
  expect(reactivate.status()).toBe(403);
  expect(((await reactivate.json()) as { message?: string }).message).toContain("LAP IT");
  expect((await shop.delete(`/api/admin/users/${id}`)).status()).toBe(403);
  const list = (await (await shop.get("/api/admin/users")).json()) as { users: { id: string; status: string; suspendedByPlatform: boolean }[] };
  expect(list.users.find((u) => u.id === id)).toMatchObject({ status: "suspended", suspendedByPlatform: true });

  // LAP IT reactivates it; then the shop is in charge again (and cleans up).
  expect((await lapStatus("active")).status()).toBe(200);
  expect((await shop.delete(`/api/admin/users/${id}`)).status()).toBe(200);
  await lap.dispose();
  await shop.dispose();
});
