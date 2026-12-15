import pg from "pg";
import { expect, test } from "@playwright/test";
import { STAMP, adminCredentials, loginStaffUi, newUiContext } from "./helpers";

// Physical count: an admin starts a count on a fixture branch, counts its one product lower than expected,
// completes the count and sees the count correction in Movements.
// Run against the test-branch server (E2E_BASE_URL=http://localhost:3101 with scripts/with-test-db.mjs).
// The branch, product and stock are made for this run only (tagged with STAMP) and removed afterwards, so no
// count is ever left in progress on a shared branch.

const BRANCH = { code: `E2EC${STAMP}`.toUpperCase(), name: `E2E Count ${STAMP}` };
const P = { sku: `E2ECNT${STAMP}`, name: `E2E Count Belly ${STAMP}` };

async function db<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Run the e2e tests with `pnpm test:e2e:testdb`.");
  if (url.includes("ep-misty-credit-biqqi1z6")) throw new Error("Refusing to change the production database.");
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

async function wipeFixture() {
  await db(async (c) => {
    const branches = (await c.query("select id from branches where code = $1", [BRANCH.code])).rows.map((r) => r.id);
    const products = (await c.query("select id from products where sku = $1", [P.sku])).rows.map((r) => r.id);
    const bp = (await c.query("select id from branch_products where product_id = any($1) or branch_id = any($2)", [products, branches])).rows.map((r) => r.id);
    await c.query("delete from inventory_movements where branch_product_id = any($1)", [bp]);
    await c.query("delete from physical_counts where branch_id = any($1)", [branches]); // lines cascade
    await c.query("delete from inventory_batches where branch_product_id = any($1)", [bp]);
    await c.query("delete from branch_products where id = any($1)", [bp]);
    await c.query("delete from products where id = any($1)", [products]);
    await c.query("delete from branches where id = any($1)", [branches]);
  });
}

/** A Manila calendar date `days` from today, 'YYYY-MM-DD'. */
const manilaDate = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + days * 86_400_000));

async function makeFixture() {
  await db(async (c) => {
    const branchId = (
      await c.query(
        "insert into branches (id, code, name, phone, status, delivery_enabled, pickup_enabled, updated_at) values (gen_random_uuid(), $1, $2, '09170000000', 'paused', false, false, now()) returning id",
        [BRANCH.code, BRANCH.name],
      )
    ).rows[0].id;
    const productId = (
      await c.query(
        `insert into products (id, sku, name, pos_name, unit, sold_by_weight, weight_choices_g, storage, special_discount_eligible, is_active, updated_at)
         values (gen_random_uuid(), $1, $2, $2, 'kg', true, '{}', 'fresh', false, true, now()) returning id`,
        [P.sku, P.name],
      )
    ).rows[0].id;
    const bp = (
      await c.query(
        "insert into branch_products (id, product_id, branch_id, price_cents, is_available, reorder_point, updated_at) values (gen_random_uuid(), $1, $2, 30000, false, 0, now()) returning id",
        [productId, branchId],
      )
    ).rows[0].id;
    await c.query(
      "insert into inventory_batches (id, branch_product_id, initial_quantity, quantity, expiry_date, received_at) values (gen_random_uuid(), $1, 2000, 2000, $2, now())",
      [bp, manilaDate(7)],
    );
    // Expired meat still on the shelf: not part of expected, shown in its own column.
    await c.query(
      "insert into inventory_batches (id, branch_product_id, initial_quantity, quantity, expiry_date, received_at) values (gen_random_uuid(), $1, 300, 300, $2, now())",
      [bp, manilaDate(-2)],
    );
  });
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  adminCredentials();
  await wipeFixture();
  await makeFixture();
});

test.afterAll(async () => {
  await wipeFixture();
});

test("admin starts a count, counts one line lower, completes it and sees the correction in Movements", async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);

  await page.goto("/internal/inventory?tab=count");
  await page.getByLabel("Branch", { exact: true }).selectOption({ label: `${BRANCH.name} (paused)` });
  await page.waitForURL(/branch=/);

  const take = page.getByRole("region", { name: "Physical Count" });
  await expect(take.getByText("No count in progress.")).toBeVisible();
  await take.getByRole("button", { name: "Start count" }).click();
  await expect(take.getByText(/Count in progress/)).toBeVisible();

  const row = take.getByRole("row", { name: new RegExp(P.name) });
  await expect(take.getByText("Count only stock that is not expired. Write off expired stock on Stock levels first.")).toBeVisible();
  await expect(take.getByRole("columnheader", { name: "Expired" })).toBeVisible();
  await expect(row.getByText("2 kg", { exact: true })).toBeVisible(); // expected
  await expect(row.getByText("0.3 kg", { exact: true })).toBeVisible(); // expired, not counted
  await row.getByLabel(`Counted ${P.name}`).fill("1.5");
  await expect(row.getByText("−0.5 kg")).toBeVisible();

  await take.getByRole("button", { name: "Complete count" }).click();
  const confirm = page.getByRole("dialog", { name: "Complete this count?" });
  await confirm.getByRole("button", { name: "Complete count" }).click();
  await expect(confirm).toBeHidden();
  await expect(take.getByText("No count in progress.")).toBeVisible();

  const past = page.getByRole("region", { name: "Past counts" });
  await expect(past.getByRole("row")).toHaveCount(2); // header + this count

  await page.getByRole("link", { name: "Movements" }).click();
  const ledger = page.getByRole("region", { name: "Movements" });
  await ledger.getByLabel("Search products").fill(P.sku);
  const mv = ledger.getByRole("row", { name: new RegExp(P.name) }).filter({ hasText: "Count correction" });
  await expect(mv).toBeVisible();
  await expect(mv.getByText("-0.5 kg")).toBeVisible();
  await expect(mv.getByText("Physical count: counted 1.5 kg, expected 2 kg")).toBeVisible();

  await page.getByRole("link", { name: "Stock levels" }).click();
  const stock = page.getByRole("region", { name: "Stock levels" });
  await stock.getByLabel("Search products").fill(P.name);
  await expect(stock.getByRole("row", { name: new RegExp(P.name) }).getByText("1.5 kg", { exact: true })).toBeVisible();
  await context.close();
});
