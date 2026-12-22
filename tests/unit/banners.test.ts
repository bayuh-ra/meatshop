import { describe, expect, it } from "vitest";
import { GRADIENTS, bannerCreateSchema, reorderSchema } from "../../schema/banners";

const UUID = "00000000-0000-4000-8000-000000000001";
const base = { title: "Payday Pork Sale", color: GRADIENTS[0].value };

describe("bannerCreateSchema", () => {
  it("accepts a minimal valid banner and defaults active to true", () => {
    const r = bannerCreateSchema.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.active).toBe(true);
  });
  it("requires a title", () => {
    expect(bannerCreateSchema.safeParse({ ...base, title: "" }).success).toBe(false);
  });
  it("caps the title at 80 characters", () => {
    expect(bannerCreateSchema.safeParse({ ...base, title: "x".repeat(81) }).success).toBe(false);
  });
  it("caps the subtitle at 120 characters", () => {
    expect(bannerCreateSchema.safeParse({ ...base, subtitle: "x".repeat(121) }).success).toBe(false);
  });
  it("rejects a color outside the gradient list", () => {
    expect(bannerCreateSchema.safeParse({ ...base, color: "from-black to-black" }).success).toBe(false);
  });
  it("accepts an internal href but rejects external, protocol-relative, backslash and javascript hrefs", () => {
    expect(bannerCreateSchema.safeParse({ ...base, href: "/categories" }).success).toBe(true);
    expect(bannerCreateSchema.safeParse({ ...base, href: "/" }).success).toBe(true);
    expect(bannerCreateSchema.safeParse({ ...base, href: "https://evil.example.com" }).success).toBe(false);
    expect(bannerCreateSchema.safeParse({ ...base, href: "javascript:alert(1)" }).success).toBe(false);
    // Open-redirect vectors the browser resolves to an external origin:
    expect(bannerCreateSchema.safeParse({ ...base, href: "//evil.example.com" }).success).toBe(false);
    expect(bannerCreateSchema.safeParse({ ...base, href: "/\\evil.example.com" }).success).toBe(false);
  });
  it("accepts branchId as a uuid or null, rejects a non-uuid", () => {
    expect(bannerCreateSchema.safeParse({ ...base, branchId: null }).success).toBe(true);
    expect(bannerCreateSchema.safeParse({ ...base, branchId: UUID }).success).toBe(true);
    expect(bannerCreateSchema.safeParse({ ...base, branchId: "not-a-uuid" }).success).toBe(false);
  });
});

describe("reorderSchema", () => {
  it("accepts an ordered list of id + sort", () => {
    expect(reorderSchema.safeParse({ order: [{ id: UUID, sort: 0 }] }).success).toBe(true);
  });
  it("rejects a negative sort", () => {
    expect(reorderSchema.safeParse({ order: [{ id: UUID, sort: -1 }] }).success).toBe(false);
  });
  it("rejects an empty order list", () => {
    expect(reorderSchema.safeParse({ order: [] }).success).toBe(false);
  });
});
