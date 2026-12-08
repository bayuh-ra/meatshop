import { expect, test } from "@playwright/test";
import { adminCredentials, newUiContext, loginStaffUi } from "./helpers";

// Staff login goes straight to the dashboard (not the "Email confirmed" page).
// Run against the test-branch server: `pnpm dev:testdb` + `pnpm test:e2e:testdb`.
test("staff login lands on the dashboard", async ({ browser }) => {
  const { username, password } = adminCredentials();
  const page = await loginStaffUi(await newUiContext(browser), username, password);
  await expect(page).toHaveURL(/\/internal\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Email confirmed" })).toHaveCount(0);
});
