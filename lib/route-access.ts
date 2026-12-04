export type RouteKind = "public" | "customer" | "staff" | "api-admin";

const CUSTOMER = ["account", "my-orders", "checkout", "credits"];
const STAFF = [
  "dashboard", "orders", "inventory", "catalog", "customers", "delivery", "reports",
  "admin", "platform", "rider", "staff", "support", "promotions", "purchasing",
];

// Matches by whole path segment: "/orders" and "/orders/abc" match, "/ordersx" does not.
export function classifyPath(pathname: string): RouteKind {
  const segments = pathname.split("/").filter(Boolean);
  const [first, second] = segments;
  if (first === "api") return second === "admin" ? "api-admin" : "public";
  if (!first) return "public";
  if (CUSTOMER.includes(first)) return "customer";
  if (STAFF.includes(first)) return "staff";
  return "public";
}
