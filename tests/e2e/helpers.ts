import { expect, request as pwRequest, type APIRequestContext, type Browser, type BrowserContext } from "@playwright/test";

export const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3100";
export const PASSWORD = "E2e-Test-Pass-1!";

// Every email carries this run stamp, so a re-run never collides with an earlier run.
export const STAMP = Date.now().toString(36);
let counter = 0;
export const uniqueEmail = (label: string) => `e2e-${label}-${STAMP}-${++counter}@example.test`;

// Sign-in and register limits are per IP. A single valid IPv4 in X-Forwarded-For is what both
// Better Auth and our own rate limiter read, so each test context gets its own address and
// tests cannot use up each other's limits (or yours).
export function randomIp(): string {
  const n = () => 1 + Math.floor(Math.random() * 253);
  return `10.${n()}.${n()}.${n()}`;
}

const headers = (ip: string) => ({ "x-forwarded-for": ip, origin: BASE_URL });

export function newApi(ip: string = randomIp()): Promise<APIRequestContext> {
  return pwRequest.newContext({ baseURL: BASE_URL, extraHTTPHeaders: headers(ip) });
}

/** A browser context whose requests come from their own fake IP. */
export function newUiContext(browser: Browser, ip: string = randomIp()): Promise<BrowserContext> {
  return browser.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { "x-forwarded-for": ip } });
}

export async function signInApi(api: APIRequestContext, email: string, password: string) {
  const res = await api.post("/api/auth/sign-in/email", { data: { email, password } });
  expect(res.status(), `sign-in as ${email}`).toBe(200);
}

export function adminCredentials(): { email: string; password: string } {
  const email = process.env.E2E_ADMIN_EMAIL;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error("Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD (the seeded platform admin) before running the e2e tests.");
  }
  return { email, password };
}

export async function signedInAdminApi(): Promise<APIRequestContext> {
  const { email, password } = adminCredentials();
  const api = await newApi();
  await signInApi(api, email, password);
  return api;
}

export async function registerCustomerApi(api: APIRequestContext, label = "customer") {
  const email = uniqueEmail(label);
  const res = await api.post("/api/register", {
    data: { email, password: PASSWORD, confirmPassword: PASSWORD, firstName: "E2E", lastName: "Customer", mobile: "09171234567" },
  });
  expect(res.status(), "register").toBe(201);
  return { email, password: PASSWORD };
}

export async function roleIdByName(admin: APIRequestContext, name: string): Promise<string> {
  const res = await admin.get("/api/admin/roles");
  expect(res.status()).toBe(200);
  const { roles } = (await res.json()) as { roles: { id: string; name: string }[] };
  const role = roles.find((r) => r.name === name);
  if (!role) throw new Error(`Role "${name}" not found. Has the seed been run?`);
  return role.id;
}

/** The id of the permission for a module key and an action key, e.g. ("users", "create"). */
export async function permissionId(admin: APIRequestContext, moduleKey: string, actionKey: string): Promise<string> {
  const res = await admin.get("/api/admin/permissions");
  expect(res.status()).toBe(200);
  const grid = (await res.json()) as {
    modules: { id: string; key: string }[];
    actions: { id: string; key: string }[];
    permissions: { id: string; moduleId: string; actionId: string }[];
  };
  const moduleId = grid.modules.find((m) => m.key === moduleKey)?.id;
  const actionId = grid.actions.find((a) => a.key === actionKey)?.id;
  const perm = grid.permissions.find((p) => p.moduleId === moduleId && p.actionId === actionId);
  if (!perm) throw new Error(`Permission ${moduleKey}:${actionKey} not found`);
  return perm.id;
}

export async function createRole(admin: APIRequestContext, name: string, scope: "own_branch" | "all_branches", permissionIds: string[]): Promise<string> {
  const res = await admin.post("/api/admin/roles", { data: { name, scope, permissionIds } });
  expect(res.status(), `create role ${name}`).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

export async function createStaff(
  actor: APIRequestContext,
  input: { roleId: string; branchId: string; label: string },
): Promise<{ id: string; email: string; password: string }> {
  const email = uniqueEmail(input.label);
  const res = await actor.post("/api/admin/users", {
    data: { email, name: `E2E ${input.label}`, password: PASSWORD, userType: "branch_staff", roleId: input.roleId, branchId: input.branchId },
  });
  expect(res.status(), `create staff ${input.label}`).toBe(201);
  return { id: ((await res.json()) as { id: string }).id, email, password: PASSWORD };
}

export async function signInStaffUi(context: BrowserContext, email: string, password: string) {
  const page = await context.newPage();
  await page.goto("/internal/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Staff login" }).click();
  await page.waitForURL("**/internal/dashboard");
  return page;
}

/**
 * Phase 0 has no branch API, so the ids of the two test branches are read from the
 * "Add user" form (the option values are the branch ids). Needs `npm run e2e:setup` first.
 */
export async function findTestBranchIds(browser: Browser): Promise<{ a: string; b: string }> {
  const { email, password } = adminCredentials();
  const context = await newUiContext(browser);
  try {
    const page = await signInStaffUi(context, email, password);
    await page.goto("/internal/admin/users");
    await page.getByRole("button", { name: "Add user" }).click();
    const options = await page.locator('select[name="branchId"] option').evaluateAll((els) =>
      els.map((o) => ({ id: (o as HTMLOptionElement).value, name: o.textContent ?? "" })),
    );
    const a = options.find((o) => o.name.trim() === "E2E Branch A")?.id;
    const b = options.find((o) => o.name.trim() === "E2E Branch B")?.id;
    if (!a || !b) throw new Error('Branches "E2E Branch A" and "E2E Branch B" not found. Run `npm run e2e:setup` once first.');
    return { a, b };
  } finally {
    await context.close();
  }
}
