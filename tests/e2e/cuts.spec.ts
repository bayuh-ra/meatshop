import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { BASE_URL, STAMP, adminCredentials, newUiContext, signedInAdminApi } from "./helpers";

// Cuts editor behaviour. Run against the test-branch server: `pnpm dev:testdb` (port 3101),
// with E2E_BASE_URL / E2E_ADMIN_* from .env.test.local. Everything made here is removed afterwards.

let admin: APIRequestContext;
let catA: string;
let catB: string;
const cutIds: string[] = [];
const name = (s: string) => `E2E ${s} ${STAMP}`;

async function newCategory(label: string, color: string) {
  const res = await admin.post("/api/admin/categories", { data: { name: name(label), color, showInApp: true, coldChainRequired: false } });
  expect(res.status(), `create category ${label}`).toBe(201);
  return (await res.json()).id as string;
}
async function newCut(label: string, categoryIds: string[]) {
  const res = await admin.post("/api/admin/cuts", { data: { name: name(label), feeType: "free", fee: "", prepMins: 0, categoryIds, isActive: true } });
  expect(res.status(), `create cut ${label}`).toBe(201);
  const { id } = await res.json();
  cutIds.push(id);
  return id as string;
}
async function openCut(page: Page, label: string) {
  await page.goto("/internal/catalog/cuts");
  await page.locator("main ul button", { hasText: name(label) }).click();
  await expect(page.getByRole("heading", { name: name(label) })).toBeVisible();
}
const save = (page: Page) => page.getByRole("button", { name: "Save changes" });
const chip = (page: Page, label: string) => page.getByRole("group", { name: "Offer on" }).getByRole("button", { name: new RegExp(name(label)) });

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  adminCredentials();
  admin = await signedInAdminApi();
  catA = await newCategory("Cat A", "#2255aa");
  catB = await newCategory("Cat B", "#aa5522");
});

test.afterAll(async () => {
  for (const id of cutIds) await admin.delete(`/api/admin/cuts/${id}`);
  for (const id of [catA, catB]) if (id) await admin.delete(`/api/admin/categories/${id}`);
});

/** A page logged in as the test admin. Logs in through the context's own requests, so its cookie is shared. */
async function signedInPage(browser: import("@playwright/test").Browser) {
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const res = await context.request.post("/api/auth/sign-in/username", { data: { username, password }, headers: { origin: BASE_URL } });
  expect(res.status(), "login").toBe(200);
  return context.newPage();
}

test("re-ticking categories in another order is not a change", async ({ browser }) => {
  await newCut("Order", [catA, catB]);
  const page = await signedInPage(browser);
  await openCut(page, "Order");
  await expect(save(page)).toBeDisabled();
  await chip(page, "Cat A").click();
  await expect(save(page)).toBeEnabled();
  await chip(page, "Cat A").click();
  await expect(save(page)).toBeDisabled();
});

test("Free clears and greys the amount and hides the unit", async ({ browser }) => {
  await newCut("Free", [catA]);
  const page = await signedInPage(browser);
  await openCut(page, "Free");
  const amount = page.getByLabel("Add-on amount");
  await page.getByRole("button", { name: "Per kg" }).click();
  await amount.fill("20");
  await expect(page.locator("form").getByText("/kg")).toBeVisible();
  await page.getByRole("button", { name: "Free", exact: true }).click();
  await expect(amount).toBeDisabled();
  await expect(amount).toHaveValue("");
  await expect(page.locator("form").getByText("/kg")).toHaveCount(0);
});

test("prep stepper changes minutes and Cancel puts them back", async ({ browser }) => {
  await newCut("Stepper", [catA]);
  const page = await signedInPage(browser);
  await openCut(page, "Stepper");
  const more = page.getByRole("button", { name: "1 minute more" });
  await more.click();
  await more.click();
  await expect(page.locator("form [aria-live]")).toHaveText("+2 min");
  await expect(save(page)).toBeEnabled();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator("form [aria-live]")).toHaveText("+0 min");
  await expect(save(page)).toBeDisabled();
});

test("saving a cut deleted in another tab says so and drops it from the list", async ({ browser }) => {
  const id = await newCut("Gone", [catA]);
  const page = await signedInPage(browser);
  await openCut(page, "Gone");
  expect((await admin.delete(`/api/admin/cuts/${id}`)).status()).toBe(200);
  await page.locator("#name").fill(name("Gone renamed"));
  await save(page).click();
  await expect(page.getByText("This cut was deleted, maybe in another tab.")).toBeVisible();
  await expect(page.locator("main ul button", { hasText: name("Gone") })).toHaveCount(0);
});
