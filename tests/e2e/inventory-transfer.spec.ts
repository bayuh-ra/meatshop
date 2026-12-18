import pg from "pg";
import { expect, test } from "@playwright/test";
import { STAMP, adminCredentials, loginStaffUi, newUiContext } from "./helpers";

// Transfers: an admin sends 1 kg from branch A to branch B, then (as branch B) receives it; B's stock shows 1 kg.
// Run against the test-branch server (E2E_BASE_URL=http://localhost:3101 with scripts/with-test-db.mjs).
// Both branches, the product and its stock are made for this run only (tagged with STAMP) and removed afterwards.

const A = { code: `E2ETA${STAMP}`.toUpperCase(), name: `E2E Transfer A ${STAMP}` };
const B = { code: `E2ETB${STAMP}`.toUpperCase(), name: `E2E Transfer B ${STAMP}` };
const P = { sku: `E2ETRF${STAMP}`, name: `E2E Transfer Belly ${STAMP}` };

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
    const branches = (await c.query("select id from branches where code = any($1)", [[A.code, B.code]])).rows.map((r) => r.id);
    const products = (await c.query("select id from products where sku = $1", [P.sku])).rows.map((r) => r.id);
    const bp = (await c.query("select id from branch_products where product_id = any($1) or branch_id = any($2)", [products, branches])).rows.map((r) => r.id);
    await c.query("delete from inventory_movements where branch_product_id = any($1)", [bp]);
    await c.query("delete from stock_transfers where from_branch_id = any($1) or to_branch_id = any($1)", [branches]); // lines cascade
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
    const branch = async (b: { code: string; name: string }) =>
      (
        await c.query(
          "insert into branches (id, code, name, phone, status, delivery_enabled, pickup_enabled, updated_at) values (gen_random_uuid(), $1, $2, '09170000000', 'paused', false, false, now()) returning id",
          [b.code, b.name],
        )
      ).rows[0].id as string;
    const branchA = await branch(A);
    const branchB = await branch(B);
    const productId = (
      await c.query(
        `insert into products (id, sku, name, pos_name, unit, sold_by_weight, weight_choices_g, storage, special_discount_eligible, is_active, updated_at)
         values (gen_random_uuid(), $1, $2, $2, 'kg', true, '{}', 'fresh', false, true, now()) returning id`,
        [P.sku, P.name],
      )
    ).rows[0].id;
    const bp = async (branchId: string) =>
      (
        await c.query(
          "insert into branch_products (id, product_id, branch_id, price_cents, is_available, reorder_point, updated_at) values (gen_random_uuid(), $1, $2, 30000, false, 0, now()) returning id",
          [productId, branchId],
        )
      ).rows[0].id as string;
    const bpA = await bp(branchA);
    await bp(branchB);
    await c.query(
      "insert into inventory_batches (id, branch_product_id, initial_quantity, quantity, expiry_date, received_at) values (gen_random_uuid(), $1, 2000, 2000, $2, now())",
      [bpA, manilaDate(7)],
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

test("admin sends 1 kg from branch A, receives it at branch B, and B's stock shows 1 kg", async ({ browser }) => {
  test.setTimeout(120_000);
  const { username, password } = adminCredentials();
  const context = await newUiContext(browser);
  const page = await loginStaffUi(context, username, password);

  await page.goto("/internal/inventory?tab=transfers");
  await page.getByLabel("Branch", { exact: true }).selectOption({ label: `${A.name} (paused)` });
  await page.waitForURL(/branch=/);

  const transfers = page.getByRole("region", { name: "Transfers" });
  await expect(transfers.getByText("No transfers in or out of this branch yet.")).toBeVisible();
  await transfers.getByRole("button", { name: "Send stock" }).click();

  const dialog = page.getByRole("dialog", { name: "Send stock" });
  await dialog.getByLabel("Send to").selectOption({ label: B.name });
  await dialog.getByLabel("Product").selectOption({ label: `${P.name} (${P.sku}) · 2 kg on hand` });
  await dialog.getByLabel("Quantity").fill("1");
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dialog).toBeHidden();

  const sent = transfers.getByRole("row", { name: new RegExp(P.name) });
  await expect(sent.getByText(`To ${B.name}`)).toBeVisible();
  await expect(sent.getByText("Dispatched")).toBeVisible();
  await expect(sent.getByText(`${P.name} · 1 kg`)).toBeVisible();
  await expect(sent.getByRole("button", { name: /Receive/ })).toHaveCount(0); // the sender can't receive

  // Branch B receives it.
  await page.getByLabel("Branch", { exact: true }).selectOption({ label: `${B.name} (paused)` });
  const incoming = page.getByRole("region", { name: "Transfers" }).getByRole("row", { name: new RegExp(P.name) });
  await expect(incoming.getByText(`From ${A.name}`)).toBeVisible();
  await incoming.getByRole("button", { name: /^Receive TRF-/ }).click();
  const confirm = page.getByRole("dialog", { name: "Receive this transfer?" });
  await confirm.getByRole("button", { name: "Receive" }).click();
  await expect(confirm).toBeHidden();
  await expect(incoming.getByText("Received")).toBeVisible();

  await page.getByRole("link", { name: "Stock levels" }).click();
  const stock = page.getByRole("region", { name: "Stock levels" });
  await stock.getByLabel("Search products").fill(P.name);
  await expect(stock.getByRole("row", { name: new RegExp(P.name) }).getByText("1 kg", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Movements" }).click();
  const ledger = page.getByRole("region", { name: "Movements" });
  await ledger.getByLabel("Search products").fill(P.sku);
  await expect(ledger.getByRole("row", { name: new RegExp(P.name) }).filter({ hasText: "Transfer in" })).toBeVisible();
  await context.close();
});
