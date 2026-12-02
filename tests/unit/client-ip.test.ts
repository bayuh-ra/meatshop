import { describe, expect, it } from "vitest";
import { clientIp } from "../../src/server/client-ip";

const h = (o: Record<string, string>) => new Headers(o);

describe("clientIp", () => {
  it("uses a single x-forwarded-for value", () => expect(clientIp(h({ "x-forwarded-for": "1.1.1.1" }))).toBe("1.1.1.1"));
  it("uses the right-most value of several, trimmed", () =>
    expect(clientIp(h({ "x-forwarded-for": "2.2.2.2, 3.3.3.3 ,  4.4.4.4 " }))).toBe("4.4.4.4"));
  it("ignores a spoofed left-most value", () =>
    expect(clientIp(h({ "x-forwarded-for": "9.9.9.9, 4.4.4.4" }))).not.toBe("9.9.9.9"));
  it("falls back to x-real-ip", () => expect(clientIp(h({ "x-real-ip": " 5.5.5.5 " }))).toBe("5.5.5.5"));
  it("returns unknown when nothing is present", () => expect(clientIp(h({}))).toBe("unknown"));
});
