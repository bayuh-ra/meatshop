import { describe, expect, it, vi } from "vitest";

vi.mock("better-auth/cookies", () => ({ getSessionCookie: vi.fn() }));
vi.mock("next/server", () => ({ NextResponse: {}, NextRequest: class {} }));

import { config } from "../../proxy";

// Next compiles the matcher as a path-to-regexp pattern; this one is plain regex syntax.
const matches = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);

describe("proxy matcher", () => {
  it.each(["/logo.png", "/images/a.jpg", "/x.svg"])("skips real image files: %s", (p) => expect(matches(p)).toBe(false));
  it.each(["/internal/dashboard", "/api/admin/users", "/internal/orders/xpng", "/internal/orders/apng", "/internal/admin/jpg"])("runs the proxy for %s", (p) => expect(matches(p)).toBe(true));
});
