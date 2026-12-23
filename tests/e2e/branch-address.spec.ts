import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { adminCredentials, loginStaffUi, newUiContext } from "./helpers";

// Give a branch its address and map pin, then see Dispatch use it. Run with `pnpm test:e2e:testdb`.
const CODE = `E2E${Date.now().toString().slice(-7)}`;
const NAME = `E2E address ${CODE}`;
const NO_PIN = "This branch has no map pin";

async function db<T extends pg.QueryResultRow>(sql: string, params: unknown[]): Promise<T[]> {
  const url = process.env.DATABASE_URL;
  if (!url || url.includes("ep-misty-credit-biqqi1z6")) throw new Error("Run the e2e tests with `pnpm test:e2e:testdb`.");
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return (await c.query<T>(sql, params)).rows;
  } finally {
    await c.end();
  }
}

test.beforeAll(async () => {
  await db(
    "insert into branches (id, code, name, type, phone, status, delivery_enabled, pickup_enabled, updated_at) values (gen_random_uuid(), $1, $2, 'store', '09170000000', 'active', true, true, now())",
    [CODE, NAME],
  );
});

test.afterAll(async () => {
  const rows = await db<{ address_id: string | null }>("delete from branches where code = $1 returning address_id", [CODE]);
  await db("delete from addresses where id = any($1::uuid[])", [rows.flatMap((r) => r.address_id ?? [])]);
});

async function pick(page: Page, label: string, option: string) {
  await page.getByRole("dialog").getByLabel(label).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function openDispatch(page: Page) {
  await page.goto("/internal/delivery/dispatch");
  await page.getByRole("combobox", { name: /branch/i }).selectOption({ label: NAME });
}

test("a branch gets its address and pin, and Dispatch stops warning", async ({ browser }) => {
  test.setTimeout(150_000);
  const { username, password } = adminCredentials();
  const page = await loginStaffUi(await newUiContext(browser), username, password);
  await openDispatch(page);
  await expect(page.getByText(NO_PIN)).toBeVisible();

  await page.goto("/internal/admin/branches");
  await page.getByPlaceholder("Search branches").fill(CODE); // the list has pages
  const open = page.getByRole("button", { name: `Address and map pin of ${NAME}` });
  await open.click();
  const dialog = page.getByRole("dialog", { name: `Address · ${NAME}` });
  await pick(page, "Region", "Region XI (Davao Region)");
  await pick(page, "Province", "Davao del Sur");
  await pick(page, "City / Municipality", "City of Digos");
  await pick(page, "Barangay", "Aplaya");
  await dialog.getByLabel("Building no. and street").fill("Rizal Ave");
  await dialog.getByLabel("Postal code").fill("8002");

  // No pin placed: nothing is saved.
  await dialog.getByRole("button", { name: "Save address" }).click();
  await expect(dialog.getByText("Place the pin on the map")).toBeVisible();

  await dialog.locator(".leaflet-container").click({ position: { x: 120, y: 120 } });
  await expect(dialog.locator(".leaflet-marker-icon")).toBeVisible();
  await page.screenshot({ path: "test-results/branch-address.png" });
  await dialog.getByRole("button", { name: "Save address" }).click();
  await expect(dialog).toBeHidden();

  // Reopened, the saved choices and pin are there.
  await open.click();
  await expect(dialog.getByLabel("Barangay")).toHaveText("Aplaya");
  await expect(dialog.getByLabel("City / Municipality")).toHaveText("City of Digos");
  await expect(dialog.locator(".leaflet-marker-icon")).toBeVisible();
  // Another province empties the city and barangay under it.
  await pick(page, "Province", "Davao del Norte");
  await expect(dialog.getByLabel("Barangay")).not.toHaveText("Aplaya");
  await expect(dialog.getByLabel("City / Municipality")).not.toHaveText("City of Digos");

  await openDispatch(page);
  await expect(page.getByText(NO_PIN)).toBeHidden();
  await page.screenshot({ path: "test-results/branch-dispatch.png" });
});
