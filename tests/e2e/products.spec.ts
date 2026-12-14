import { readFileSync } from "node:fs";
import pg from "pg";
import { expect, test, type APIRequestContext } from "@playwright/test";
import {
  BASE_URL, STAMP, adminCredentials, createStaff, findTestBranchIds, loginApi, loginStaffUi, newApi, newUiContext, roleIdByName, signedInAdminApi,
} from "./helpers";

// iBS import and the Products screen. Run with `pnpm test:e2e:testdb` against the test-branch server (port 3101).
// Imports tests/fixtures/ibs-items.tsv; its products, class maps and this run's categories are removed from the test database before and after.

const FIXTURE = readFileSync("tests/fixtures/ibs-items.tsv");
const CODES = FIXTURE.toString("latin1").split(/\r?\n/).slice(1).map((l) => l.split("\t")[1]).filter(Boolean);
const CLASSES = [...new Set(FIXTURE.toString("latin1").split(/\r?\n/).slice(1).map((l) => l.split("\t")[4]).filter(Boolean))];

let admin: APIRequestContext;
let branchA: string;
let branchB: string;
const createdUserIds: string[] = [];

/** Removes the fixture's products and class maps. Test database only. */
async function wipeFixture() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Run the e2e tests with `pnpm test:e2e:testdb`.");
  if (url.includes("ep-misty-credit-biqqi1z6")) throw new Error("Refusing to change the production database.");
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    const ids = (await c.query("select id from products where sku = any($1)", [CODES])).rows.map((r) => r.id);
    for (const t of ["branch_products", "product_categories", "product_cut_options", "product_images"]) {
      await c.query(`delete from ${t} where product_id = any($1)`, [ids]);
    }
    await c.query("delete from products where id = any($1)", [ids]);
    await c.query("delete from pos_class_maps where pos_class = any($1)", [CLASSES]);
    await c.query("delete from categories where name like $1 and parent_id is null", [`E2E % ${STAMP}`]);
  } finally {
    await c.end();
  }
}

async function product(sku: string) {
  const { products } = (await (await admin.get("/api/admin/products")).json()) as { products: { id: string; sku: string; branches: { branchId: string; isAvailable: boolean }[] }[] };
  const p = products.find((x) => x.sku === sku);
  expect(p, sku).toBeTruthy();
  return p!;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  adminCredentials();
  admin = await signedInAdminApi();
  await wipeFixture();
  ({ a: branchA, b: branchB } = await findTestBranchIds(browser));
});

test.afterAll(async () => {
  await wipeFixture();
  for (const id of createdUserIds) await admin.delete(`/api/admin/users/${id}`);
  await admin.dispose();
});

test("admin previews the iBS file, maps classes and imports", async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);
  await page.goto("/internal/catalog/products");
  await page.getByRole("link", { name: "Import from iBS" }).click();
  await expect(page).toHaveURL(/\/internal\/catalog\/import$/);

  await page.getByLabel("iBS export file").setInputFiles({ name: "items.tsv", mimeType: "text/tab-separated-values", buffer: FIXTURE });
  await expect(page.getByRole("heading", { name: "iBS classes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import", exact: true })).toBeDisabled();

  // Every class becomes a new category; FROZEN and MANOK share one.
  await page.getByRole("button", { name: "New category for each unmapped class" }).click();
  for (const cls of CLASSES) {
    const name = cls === "FROZEN" || cls === "MANOK" ? `E2E Frozen ${STAMP}` : `E2E Cat ${STAMP}`;
    await page.getByLabel(`New category name for ${cls}`).fill(name);
  }
  await page.screenshot({ path: "test-results/products-class-map-new.png", fullPage: true });
  await page.getByRole("button", { name: "Save mapping" }).click();
  await expect(page.getByText("Mapping saved · 2 categories created")).toBeVisible();
  await expect(page.getByText("Every class is mapped.")).toBeVisible();
  const { categories } = (await (await admin.get("/api/admin/categories")).json()) as { categories: { name: string; showInApp: boolean; parentId: string | null }[] };
  const made = categories.filter((c) => c.name.includes(STAMP));
  expect(made.map((c) => c.name).sort()).toEqual([`E2E Cat ${STAMP}`, `E2E Frozen ${STAMP}`]);
  expect(made.every((c) => !c.showInApp && c.parentId === null)).toBe(true);
  await expect(page.getByText(/Warnings/)).toBeVisible(); // ₱1.00 placeholders

  await page.screenshot({ path: "test-results/products-import-preview.png", fullPage: true });
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Import finished" })).toBeVisible();
  await expect(page.getByText(`${CODES.length} products added`)).toBeVisible();

  // The same file again changes nothing.
  await page.getByLabel("iBS export file").setInputFiles({ name: "items.tsv", mimeType: "text/tab-separated-values", buffer: FIXTURE });
  await expect(page.getByText("Everything already matches iBS. Nothing to import.")).toBeVisible();
  await context.close();
});

test("admin switches products online; a ₱0 product is refused", async ({ browser }) => {
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);
  await page.goto("/internal/catalog/products");

  await page.getByRole("button", { name: "Ribs Pork" }).click();
  await expect(page.getByText("From iBS (read only)")).toBeVisible();
  const ribs = page.getByRole("form", { name: "Edit Ribs Pork" });
  const firstSwitch = ribs.getByRole("switch").first();
  await firstSwitch.check();
  await expect(firstSwitch).toBeChecked();
  await page.screenshot({ path: "test-results/products-screen.png", fullPage: true });

  // ₱1 is only a warning: it can still go online.
  const lamas = await product("Item-00017");
  expect((await admin.patch(`/api/admin/products/${lamas.id}/branches/${branchA}`, { data: { online: true } })).status()).toBe(200);

  // Price ₱0 in iBS: refused with the reason.
  // FPrice is column 19 (index 18); set it to 0.00 on the Item-00018 row.
  const zero = Buffer.from(
    FIXTURE.toString("latin1")
      .split("\n")
      .map((line) => {
        const cols = line.split("\t");
        if (cols[1] === "Item-00018") cols[18] = "0.00";
        return cols.join("\t");
      })
      .join("\n"),
    "latin1",
  );
  const form = (hash?: string) => {
    const multipart: Record<string, string | { name: string; mimeType: string; buffer: Buffer }> = { file: { name: "zero.tsv", mimeType: "text/plain", buffer: zero } };
    if (hash) multipart.fileHash = hash;
    return { multipart, headers: { origin: BASE_URL } };
  };
  const preview = await (await admin.post("/api/admin/products/import/preview", form())).json();
  expect((await admin.post("/api/admin/products/import/confirm", form(preview.fileHash))).status()).toBe(200);
  const grocery = await product("Item-00018");
  const res = await admin.patch(`/api/admin/products/${grocery.id}/branches/${branchA}`, { data: { online: true } });
  expect(res.status()).toBe(409);
  expect((await res.json()).message).toBe("Price is ₱0");
  await context.close();
});

test("branch manager sees the list, switches only their own branch", async ({ browser }) => {
  const manager = await createStaff(admin, { roleId: await roleIdByName(admin, "Branch Manager"), branchId: branchA, label: "prodmgr" });
  createdUserIds.push(manager.id);
  const ribs = await product("Item-00143");

  const api = await newApi();
  await loginApi(api, manager.username, manager.password);
  expect((await api.patch(`/api/admin/products/${ribs.id}/branches/${branchB}`, { data: { online: true } })).status()).toBe(403);
  expect((await api.patch(`/api/admin/products/${ribs.id}`, { data: { name: "Hacked" } })).status()).toBe(403);
  expect((await api.post("/api/admin/products/import/preview", { multipart: { file: { name: "x.tsv", mimeType: "text/plain", buffer: FIXTURE } } })).status()).toBe(403);
  await api.dispose();

  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, manager.username, manager.password);
  await page.goto("/internal/catalog/products");
  await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Import from iBS" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ribs Pork" })).toHaveCount(0); // no editor

  const row = page.getByRole("listitem").filter({ hasText: "Item-00143" });
  await expect(row.getByRole("switch")).toHaveCount(1); // own branch only
  await row.getByRole("switch").check();
  await expect(row.getByRole("switch")).toBeChecked();
  await context.close();
});
