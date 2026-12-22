import { expect, test, type APIRequestContext } from "@playwright/test";
import { adminCredentials, signedInAdminApi, newApi, newUiContext, loginCustomerUi, registerCustomerApi } from "./helpers";

// Run with `node scripts/with-test-db.mjs npx playwright test tests/e2e/pages.spec.ts` against the
// port-3101 test-DB server, never production. Resets any page/version it changes is not needed —
// the DB-test suite owns reset; these tests only read or set known values they then assert on.

const API = "/api/admin/pages";
let admin: APIRequestContext;

test.beforeAll(async () => {
  adminCredentials();
  admin = await signedInAdminApi();
});

test.describe("admin pages API", () => {
  test("lists the five pages", async () => {
    const res = await admin.get(API);
    expect(res.status(), await res.text()).toBe(200);
    const list = (await res.json()) as { slug: string }[];
    expect(list.map((p) => p.slug).sort()).toEqual(["about", "contact", "faq", "privacy", "terms"]);
  });

  test("updates a page's title and body", async () => {
    const res = await admin.patch(`${API}/about`, { data: { title: "About E2E", body: "# About E2E" } });
    expect(res.status(), await res.text()).toBe(200);
  });

  test("returns 404 for an unknown slug", async () => {
    const res = await admin.patch(`${API}/pricing`, { data: { title: "x", body: "y" } });
    expect(res.status()).toBe(404);
  });
});

const PUB = "/pages";

test.describe("customer static pages", () => {
  test("a guest sees the admin-edited title; an unknown slug 404s", async ({ browser }) => {
    const title = `E2E Terms ${Date.now()}`;
    // Body intentionally has no `# title` heading: the page renders `title` as the only heading.
    const patch = await admin.patch(`${API}/terms`, { data: { title, body: "Be excellent to each other." } });
    expect(patch.status(), await patch.text()).toBe(200);
    const ctx = await newUiContext(browser);
    try {
      const page = await ctx.newPage();
      await page.goto(`${PUB}/terms`);
      await expect(page.getByRole("heading", { name: title })).toHaveCount(1);
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      // Unknown slug → notFound(). The app's root client shell commits a 200 before the nested
      // notFound() propagates (same for any matched route here), so assert the rendered not-found
      // UI rather than the HTTP status.
      await page.goto(`${PUB}/pricing`);
      await expect(page.getByText(/could not be found/i)).toBeVisible();
    } finally {
      await ctx.close();
    }
  });
});

test.describe("re-acceptance gate", () => {
  test("a new Terms version blocks a customer on home and on a deep-link until they accept", async ({ browser }) => {
    const reg = await registerCustomerApi(await newApi(), "gate"); // acceptance recorded at current version
    const pub = await admin.post(`${API}/terms/publish`); // bump → this customer now owes re-acceptance
    expect(pub.status(), await pub.text()).toBe(200);
    const ctx = await newUiContext(browser);
    try {
      await loginCustomerUi(ctx, reg.username, reg.password);
      const page = await ctx.newPage();
      await page.goto("/");
      await expect(page).toHaveURL(/\/accept$/); // gated on (browse)
      await page.goto("/cart");
      await expect(page).toHaveURL(/\/accept$/); // gated on (shop) deep-link — Review Focus #1
      await expect(page.getByRole("button", { name: "I agree" })).toBeVisible(); // /accept reachable — Review Focus #2
      const terms = await page.goto(`${PUB}/terms`);
      expect(terms?.status()).toBe(200); // /pages reachable while owing — Review Focus #2
      await page.goto("/accept");
      await page.getByRole("button", { name: "I agree" }).click();
      await page.waitForURL(/\/$/);
      await page.goto("/");
      await expect(page).not.toHaveURL(/\/accept$/); // cleared
    } finally {
      await ctx.close();
    }
  });

  test("a newly registered customer is not blocked by the gate", async ({ browser }) => {
    const reg = await registerCustomerApi(await newApi(), "reg");
    const ctx = await newUiContext(browser);
    try {
      await loginCustomerUi(ctx, reg.username, reg.password);
      const page = await ctx.newPage();
      await page.goto("/");
      await expect(page).not.toHaveURL(/\/accept$/);
    } finally {
      await ctx.close();
    }
  });
});
