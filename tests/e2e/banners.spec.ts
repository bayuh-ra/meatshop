import { expect, test, type APIRequestContext } from "@playwright/test";
import { adminCredentials, newUiContext, signedInAdminApi, loginStaffUi } from "./helpers";

// Run with `pnpm test:e2e:testdb` against `pnpm dev:testdb` (port 3101, Neon "test" branch), never production.
// Set E2E_BASE_URL=http://localhost:3101 so requests hit the test-DB server, not the port-3100 dev server.

const API = "/api/admin/banners";
const COLOR = "from-amber-400 to-orange-500";
let admin: APIRequestContext;
let createdId: string;
const title = `E2E Payday ${Date.now()}`;

test.beforeAll(async () => {
  adminCredentials();
  admin = await signedInAdminApi();
  const res = await admin.post(API, { data: { title, subtitle: "₱20 off per kg of liempo", color: COLOR, emoji: "🥩" } });
  expect(res.status(), await res.text()).toBe(201);
  createdId = (await res.json()).id;
});

test.afterAll(async () => {
  // Leave the shared test branch as we found it.
  if (createdId) await admin.delete(`${API}/${createdId}`);
});

test("the new banner appears in the admin list through the API", async () => {
  const res = await admin.get(API);
  expect(res.status()).toBe(200);
  const list = (await res.json()) as { id: string }[];
  expect(list.some((b) => b.id === createdId)).toBe(true);
});

test("the API rejects external and protocol-relative links", async () => {
  for (const href of ["https://evil.example.com", "//evil.example.com"]) {
    const res = await admin.post(API, { data: { title: "E2E Bad Link", color: COLOR, href } });
    expect(res.status(), `${href}: ${await res.text()}`).toBe(400);
  }
});

test("the active banner shows on the customer home", async ({ browser }) => {
  const ctx = await newUiContext(browser);
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.getByText(title, { exact: false })).toBeVisible();
  await ctx.close();
});

test("hiding a banner removes it from the customer home", async ({ browser }) => {
  const hideTitle = `E2E Hide ${Date.now()}`;
  const made = await admin.post(API, { data: { title: hideTitle, color: COLOR } });
  expect(made.status(), await made.text()).toBe(201);
  const id = (await made.json()).id as string;
  const ctx = await newUiContext(browser);
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.getByText(hideTitle, { exact: false })).toBeVisible();

  const patch = await admin.patch(`${API}/${id}`, { data: { active: false } });
  expect(patch.status(), await patch.text()).toBe(200);
  await page.reload();
  await expect(page.getByText(hideTitle, { exact: false })).toHaveCount(0);

  await ctx.close();
  await admin.delete(`${API}/${id}`);
});

test("the admin Content page shows the real Banners tab with the banner", async ({ browser }) => {
  const ctx = await newUiContext(browser);
  const { username, password } = adminCredentials();
  await loginStaffUi(ctx, username, password);
  const page = await ctx.newPage();
  await page.goto("/internal/admin/content");
  await expect(page.getByRole("button", { name: "New banner" })).toBeVisible();
  await expect(page.getByText(title, { exact: false }).first()).toBeVisible();
  await ctx.close();
});
